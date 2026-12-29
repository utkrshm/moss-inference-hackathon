from pathlib import Path
from typing import Any

import pytest
from credentials import TOKEN, bearer
from fastapi import FastAPI
from fastapi.testclient import TestClient

from fleet import cli
from fleet.config import DEFAULT_HOST, SUPERVISOR_PORT, WAREHOUSE_PORT


@pytest.fixture(autouse=True)
def isolated_environment(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.chdir(tmp_path)
    monkeypatch.delenv("FLEET_DATABASE_PATH", raising=False)
    monkeypatch.setenv("FLEET_ACCESS_TOKEN", TOKEN)


@pytest.fixture
def served(monkeypatch: pytest.MonkeyPatch) -> list[tuple[FastAPI, dict[str, Any]]]:
    calls: list[tuple[FastAPI, dict[str, Any]]] = []

    def fake_run(app: FastAPI, **options: Any) -> None:
        calls.append((app, options))

    monkeypatch.setattr(cli.uvicorn, "run", fake_run)
    return calls


def service_of(app: FastAPI) -> str:
    response = TestClient(app).get("/api/status", headers=bearer())
    return response.json()["service"]


def run(argv: list[str]) -> None:
    """Typer runs in standalone mode, so a successful command ends with exit code 0."""
    with pytest.raises(SystemExit) as exited:
        cli.main(argv)
    assert exited.value.code == 0


def test_sim_serves_the_warehouse_on_its_default_address(
    served: list[tuple[FastAPI, dict[str, Any]]],
):
    run(["sim"])
    [(app, options)] = served
    assert service_of(app) == "warehouse"
    assert (options["host"], options["port"]) == (DEFAULT_HOST, WAREHOUSE_PORT)


def test_supervisor_serves_the_supervisor_on_its_default_address(
    served: list[tuple[FastAPI, dict[str, Any]]],
):
    run(["supervisor"])
    [(app, options)] = served
    assert service_of(app) == "supervisor"
    assert (options["host"], options["port"]) == (DEFAULT_HOST, SUPERVISOR_PORT)


def test_host_and_port_can_be_overridden(served: list[tuple[FastAPI, dict[str, Any]]]):
    run(["sim", "--host", "127.0.0.2", "--port", "9100"])
    [(_, options)] = served
    assert (options["host"], options["port"]) == ("127.0.0.2", 9100)


def test_missing_token_exits_before_serving(
    served: list[tuple[FastAPI, dict[str, Any]]],
    monkeypatch: pytest.MonkeyPatch,
    capsys: pytest.CaptureFixture[str],
):
    monkeypatch.delenv("FLEET_ACCESS_TOKEN")
    with pytest.raises(SystemExit) as exited:
        cli.main(["supervisor"])
    assert exited.value.code == 2
    assert "FLEET_ACCESS_TOKEN" in capsys.readouterr().err
    assert served == []


@pytest.mark.parametrize("argv", [[], ["unknown"], ["sim", "--port", "0"], ["sim", "--port", "x"]])
def test_invalid_invocations_exit_with_usage_error(
    argv: list[str], served: list[tuple[FastAPI, dict[str, Any]]]
):
    with pytest.raises(SystemExit) as exited:
        cli.main(argv)
    assert exited.value.code == 2
    assert served == []
