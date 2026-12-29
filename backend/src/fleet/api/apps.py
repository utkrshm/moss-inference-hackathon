from collections.abc import AsyncGenerator, Callable
from contextlib import AbstractAsyncContextManager, asynccontextmanager
from datetime import UTC, datetime

from fastapi import APIRouter, Depends, FastAPI, WebSocket

from fleet.api.auth import bearer_auth
from fleet.api.errors import install_error_handlers
from fleet.api.openapi import install_openapi
from fleet.api.stream import stream_status
from fleet.config import Settings, load_settings
from fleet.contracts.errors import ErrorResponse
from fleet.contracts.status import Health, ServiceName, ServiceStatus
from fleet.storage.database import open_database
from fleet.storage.metadata import set_metadata
from fleet.storage.schema import upgrade_database
from fleet.version import VERSION


def _create_app(
    settings: Settings,
    service: ServiceName,
    lifespan: Callable[[FastAPI], AbstractAsyncContextManager[None]] | None = None,
) -> FastAPI:
    app = FastAPI(
        title=f"FLEET {service}",
        version=VERSION,
        docs_url=None,
        redoc_url=None,
        openapi_url=None,
        lifespan=lifespan,
        generate_unique_id_function=lambda route: route.name,
        responses={"default": {"model": ErrorResponse, "description": "Error"}},
    )
    install_error_handlers(app)
    install_openapi(app)
    status = ServiceStatus(service=service, status="ok", mode="scaffold", version=VERSION)

    @app.get("/healthz", openapi_extra={"security": []})
    async def get_health() -> Health:  # pyright: ignore[reportUnusedFunction]
        return Health(status="ok")

    protected = APIRouter(
        dependencies=[Depends(bearer_auth(settings.access_token))],
        responses={401: {"model": ErrorResponse, "description": "Missing or wrong access token"}},
    )

    @protected.get("/api/status")
    async def get_status() -> ServiceStatus:  # pyright: ignore[reportUnusedFunction]
        return status

    app.include_router(protected)

    @app.websocket("/ws")
    async def stream(websocket: WebSocket) -> None:  # pyright: ignore[reportUnusedFunction]
        await stream_status(websocket, settings.access_token, status)

    return app


def create_warehouse_app(settings: Settings | None = None) -> FastAPI:
    return _create_app(settings if settings is not None else load_settings(), "warehouse")


def create_supervisor_app(settings: Settings | None = None) -> FastAPI:
    settings = settings if settings is not None else load_settings()

    @asynccontextmanager
    async def lifespan(app: FastAPI) -> AsyncGenerator[None, None]:
        await upgrade_database(settings.database_path)
        async with open_database(settings.database_path) as db:
            await set_metadata(db, "supervisor_last_started_at", datetime.now(UTC).isoformat())
            yield

    return _create_app(settings, "supervisor", lifespan)
