from collections.abc import Iterator
from pathlib import Path
from typing import get_args

import pytest
from credentials import TOKEN, bearer
from fastapi.testclient import TestClient
from pydantic import SecretStr

from fleet.api.apps import create_supervisor_app, create_warehouse_app
from fleet.config import Settings
from fleet.contracts.status import ServiceName

SERVICES: tuple[ServiceName, ...] = get_args(ServiceName)


@pytest.fixture(params=SERVICES)
def service(request: pytest.FixtureRequest) -> ServiceName:
    return request.param


@pytest.fixture
def settings(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Settings:
    monkeypatch.chdir(tmp_path)
    return Settings(
        access_token=SecretStr(TOKEN),
        database_path=tmp_path / "data" / "fleet.db",
    )


@pytest.fixture
def auth_headers() -> dict[str, str]:
    return bearer()


@pytest.fixture
def warehouse(settings: Settings) -> Iterator[TestClient]:
    with TestClient(create_warehouse_app(settings)) as client:
        yield client


@pytest.fixture
def supervisor(settings: Settings) -> Iterator[TestClient]:
    with TestClient(create_supervisor_app(settings)) as client:
        yield client


@pytest.fixture
def clients(warehouse: TestClient, supervisor: TestClient) -> dict[str, TestClient]:
    return {"warehouse": warehouse, "supervisor": supervisor}
