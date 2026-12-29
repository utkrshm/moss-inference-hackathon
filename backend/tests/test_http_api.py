from pathlib import Path

import pytest
from credentials import BAD_HEADERS, TOKEN, WRONG_TOKEN
from fastapi import FastAPI
from fastapi.testclient import TestClient

from fleet.api.apps import create_supervisor_app, create_warehouse_app
from fleet.config import Settings
from fleet.contracts.errors import ErrorResponse
from fleet.contracts.status import Health, ServiceStatus


def test_healthz_is_public(service: str, clients: dict[str, TestClient]):
    response = clients[service].get("/healthz")
    assert response.status_code == 200
    assert response.json() == {"status": "ok"}
    assert Health.model_validate(response.json())


def test_status_returns_the_flat_contract(
    service: str, clients: dict[str, TestClient], auth_headers: dict[str, str]
):
    response = clients[service].get("/api/status", headers=auth_headers)
    assert response.status_code == 200
    assert response.json() == {
        "service": service,
        "status": "ok",
        "mode": "scaffold",
        "version": "0.1.0",
    }
    assert ServiceStatus.model_validate(response.json()).service == service


@pytest.mark.parametrize("headers", BAD_HEADERS.values(), ids=BAD_HEADERS)
def test_status_rejects_bad_credentials_with_challenge(
    service: str, headers: dict[str, str], clients: dict[str, TestClient]
):
    response = clients[service].get("/api/status", headers=headers)
    assert response.status_code == 401
    assert response.headers["www-authenticate"] == "Bearer"
    body = ErrorResponse.model_validate(response.json())
    assert body.error.code == "unauthorized"
    assert TOKEN not in response.text
    assert WRONG_TOKEN not in response.text


def test_token_in_query_string_is_not_accepted(warehouse: TestClient):
    response = warehouse.get("/api/status", params={"access_token": TOKEN})
    assert response.status_code == 401


def test_bearer_scheme_is_case_insensitive(warehouse: TestClient):
    response = warehouse.get("/api/status", headers={"Authorization": f"bearer {TOKEN}"})
    assert response.status_code == 200


def test_unknown_path_returns_safe_not_found(warehouse: TestClient):
    response = warehouse.get("/nope")
    assert response.status_code == 404
    body = ErrorResponse.model_validate(response.json())
    assert body.error.code == "not_found"
    assert body.error.details == []


def test_wrong_method_returns_method_not_allowed(
    warehouse: TestClient, auth_headers: dict[str, str]
):
    response = warehouse.post("/api/status", headers=auth_headers)
    assert response.status_code == 405
    assert ErrorResponse.model_validate(response.json()).error.code == "method_not_allowed"


def test_validation_errors_use_the_envelope_without_echoing_input(settings: Settings):
    app = create_warehouse_app(settings)
    add_numeric_route(app)
    response = TestClient(app).get("/numbers/not-a-number-secret")
    assert response.status_code == 422
    body = ErrorResponse.model_validate(response.json())
    assert body.error.code == "validation_error"
    assert body.error.details[0].field == "path.n"
    assert "not-a-number-secret" not in response.text


def test_unhandled_errors_are_hidden_behind_a_generic_500(settings: Settings):
    app = create_supervisor_app(settings)

    @app.get("/boom")
    async def boom() -> None:  # pyright: ignore[reportUnusedFunction]
        raise RuntimeError("database password is hunter2")

    with TestClient(app, raise_server_exceptions=False) as client:
        response = client.get("/boom")
    assert response.status_code == 500
    body = ErrorResponse.model_validate(response.json())
    assert body.error.code == "internal_error"
    assert "hunter2" not in response.text


def test_warehouse_works_when_the_database_path_cannot_be_opened(
    settings: Settings,
    tmp_path: Path,
):
    blocker = tmp_path / "not-a-directory"
    blocker.write_text("blocked")
    settings = settings.model_copy(update={"database_path": blocker / "fleet.db"})
    with TestClient(create_warehouse_app(settings)) as client:
        assert client.get("/healthz").json() == {"status": "ok"}
    assert blocker.read_text() == "blocked"


def test_interactive_docs_and_schema_are_not_exposed(warehouse: TestClient):
    for path in ("/docs", "/redoc", "/openapi.json"):
        assert warehouse.get(path).status_code == 404


def add_numeric_route(app: FastAPI) -> None:
    @app.get("/numbers/{n}")
    async def number(n: int) -> dict[str, int]:  # pyright: ignore[reportUnusedFunction]
        return {"n": n}
