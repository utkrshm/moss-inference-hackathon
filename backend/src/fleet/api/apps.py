from collections.abc import AsyncGenerator, Callable
from contextlib import AbstractAsyncContextManager, asynccontextmanager
from datetime import UTC, datetime

from fastapi import Depends, FastAPI, WebSocket

from fleet.api.auth import bearer_auth
from fleet.api.errors import install_error_handlers
from fleet.api.stream import stream_status
from fleet.config import Settings, load_settings
from fleet.contracts.status import Health, ServiceName, ServiceStatus
from fleet.storage.database import open_database
from fleet.storage.metadata import set_metadata
from fleet.storage.migrations import apply_migrations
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
    )
    install_error_handlers(app)
    status = ServiceStatus(service=service, version=VERSION)

    @app.get("/healthz", response_model=Health)
    async def health() -> Health:  # pyright: ignore[reportUnusedFunction]
        return Health()

    @app.get(
        "/api/status",
        response_model=ServiceStatus,
        dependencies=[Depends(bearer_auth(settings.access_token))],
    )
    async def service_status() -> ServiceStatus:  # pyright: ignore[reportUnusedFunction]
        return status

    @app.websocket("/ws")
    async def websocket_status(websocket: WebSocket) -> None:  # pyright: ignore[reportUnusedFunction]
        await stream_status(websocket, settings.access_token, status)

    return app


def create_warehouse_app(settings: Settings | None = None) -> FastAPI:
    return _create_app(settings if settings is not None else load_settings(), "warehouse")


def create_supervisor_app(settings: Settings | None = None) -> FastAPI:
    settings = settings if settings is not None else load_settings()

    @asynccontextmanager
    async def lifespan(app: FastAPI) -> AsyncGenerator[None, None]:
        async with open_database(settings.database_path) as db:
            await apply_migrations(db)
            await set_metadata(db, "supervisor_last_started_at", datetime.now(UTC).isoformat())
            yield

    return _create_app(settings, "supervisor", lifespan)
