import asyncio
import json
import os
import signal
import socket
import subprocess
import sys
import time
from collections.abc import Generator
from contextlib import contextmanager
from pathlib import Path

import httpx2
import pytest
from alembic.script import ScriptDirectory
from credentials import TOKEN, bearer
from websockets.sync.client import connect

from fleet.config import DEFAULT_DATABASE_PATH, DEFAULT_HOST
from fleet.contracts.status import ServiceStatusMessage
from fleet.storage.database import open_database
from fleet.storage.metadata import get_metadata
from fleet.storage.schema import alembic_config

AUTH = bearer()
FLEET = Path(sys.executable).parent / "fleet"


def free_port() -> int:
    with socket.socket() as probe:
        probe.bind((DEFAULT_HOST, 0))
        return probe.getsockname()[1]


def process_env(**extra: str) -> dict[str, str]:
    env = {k: v for k, v in os.environ.items() if not k.startswith("FLEET_")}
    return env | extra


@contextmanager
def running(service: str, cwd: Path, port: int) -> Generator[subprocess.Popen[str], None, None]:
    process = subprocess.Popen(
        [str(FLEET), service, "--port", str(port)],
        cwd=cwd,
        env=process_env(FLEET_ACCESS_TOKEN=TOKEN),
        stdout=subprocess.PIPE,
        stderr=subprocess.STDOUT,
        text=True,
    )
    try:
        wait_until_healthy(process, port)
        yield process
    finally:
        stop(process)


def wait_until_healthy(process: subprocess.Popen[str], port: int) -> None:
    deadline = time.monotonic() + 20
    while time.monotonic() < deadline:
        if process.poll() is not None:
            output = process.stdout.read() if process.stdout else ""
            pytest.fail(f"process exited with {process.returncode}: {output}")
        try:
            if httpx2.get(f"http://{DEFAULT_HOST}:{port}/healthz", timeout=1).status_code == 200:
                return
        except httpx2.TransportError:
            time.sleep(0.1)
    process.kill()
    pytest.fail("process did not become healthy")


def stop(process: subprocess.Popen[str]) -> None:
    if process.poll() is None:
        process.terminate()
        try:
            process.wait(timeout=10)
        except subprocess.TimeoutExpired:
            process.kill()
            process.wait()
    if process.stdout:
        process.stdout.close()


def read_status_message(port: int) -> ServiceStatusMessage:
    with connect(f"ws://{DEFAULT_HOST}:{port}/ws", additional_headers=AUTH) as socket_:
        return ServiceStatusMessage.model_validate(json.loads(socket_.recv(timeout=5)))


def test_missing_token_stops_the_process_with_a_clear_message(tmp_path: Path):
    result = subprocess.run(
        [str(FLEET), "sim", "--port", str(free_port())],
        cwd=tmp_path,
        env=process_env(),
        capture_output=True,
        text=True,
        timeout=30,
        check=False,
    )
    assert result.returncode == 2
    assert "FLEET_ACCESS_TOKEN" in result.stderr


def test_warehouse_process_serves_http_and_websocket_without_creating_a_database(tmp_path: Path):
    port = free_port()
    with running("sim", tmp_path, port):
        response = httpx2.get(f"http://{DEFAULT_HOST}:{port}/api/status", headers=AUTH)
        assert response.json()["service"] == "warehouse"
        assert read_status_message(port).payload.service == "warehouse"
        assert httpx2.get(f"http://{DEFAULT_HOST}:{port}/api/status").status_code == 401
    assert not (tmp_path / DEFAULT_DATABASE_PATH.parent).exists()


def test_supervisor_process_owns_the_database_and_closes_it(tmp_path: Path):
    port = free_port()
    with running("supervisor", tmp_path, port):
        assert read_status_message(port).payload.service == "supervisor"
        assert (tmp_path / DEFAULT_DATABASE_PATH).exists()

    async def inspect() -> tuple[str | None, str | None]:
        async with open_database(tmp_path / DEFAULT_DATABASE_PATH) as db:
            async with db.execute("SELECT version_num FROM alembic_version") as cursor:
                row = await cursor.fetchone()
            return await get_metadata(db, "supervisor_last_started_at"), row[0] if row else None

    started_at, current = asyncio.run(inspect())
    assert started_at is not None
    head = ScriptDirectory.from_config(alembic_config(tmp_path / DEFAULT_DATABASE_PATH))
    assert current == head.get_current_head()


def test_shutdown_finishes_with_an_active_websocket(tmp_path: Path):
    port = free_port()
    with (
        running("supervisor", tmp_path, port) as supervisor,
        connect(f"ws://{DEFAULT_HOST}:{port}/ws", additional_headers=AUTH) as socket_,
    ):
        assert ServiceStatusMessage.model_validate(json.loads(socket_.recv(timeout=5))).seq == 0
        supervisor.terminate()
        assert supervisor.wait(timeout=5) in (0, -signal.SIGTERM)
        assert supervisor.stdout is not None
        assert "Application shutdown complete." in supervisor.stdout.read()


def test_logs_show_the_address_and_never_the_token(tmp_path: Path):
    port = free_port()
    with running("sim", tmp_path, port) as warehouse:
        with connect(
            f"ws://{DEFAULT_HOST}:{port}/ws",
            additional_headers=AUTH,
        ) as socket_:
            assert ServiceStatusMessage.model_validate(json.loads(socket_.recv(timeout=5))).seq == 0
        warehouse.terminate()
        assert warehouse.wait(timeout=5) in (0, -signal.SIGTERM)
        assert warehouse.stdout is not None
        output = warehouse.stdout.read()
    assert f"Uvicorn running on http://{DEFAULT_HOST}:{port}" in output
    assert TOKEN not in output


def test_processes_run_independently(tmp_path: Path):
    supervisor_port, warehouse_port = free_port(), free_port()
    with (
        running("supervisor", tmp_path, supervisor_port) as supervisor,
        running("sim", tmp_path, warehouse_port),
    ):
        supervisor.terminate()
        supervisor.wait(timeout=10)
        with pytest.raises(httpx2.TransportError):
            httpx2.get(f"http://{DEFAULT_HOST}:{supervisor_port}/healthz", timeout=1)
        status = httpx2.get(f"http://{DEFAULT_HOST}:{warehouse_port}/api/status", headers=AUTH)
        assert status.json()["service"] == "warehouse"
        assert read_status_message(warehouse_port).seq == 0
