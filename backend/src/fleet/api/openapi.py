import json
from pathlib import Path
from typing import Any

from fastapi import FastAPI
from fastapi.openapi.utils import get_openapi
from pydantic import BaseModel, SecretStr
from pydantic.json_schema import models_json_schema

from fleet.config import Settings
from fleet.contracts.status import ServiceStatusMessage

# OpenAPI has no WebSocket operations. Each message model that /ws sends goes here,
# so that the stream schema lives in the same contract as the HTTP routes.
STREAM_MESSAGES: tuple[type[BaseModel], ...] = (ServiceStatusMessage,)


def install_openapi(app: FastAPI) -> None:
    def build() -> dict[str, Any]:
        if app.openapi_schema is None:
            schema = get_openapi(title=app.title, version=app.version, routes=app.routes)
            _, definitions = models_json_schema(
                [(model, "serialization") for model in STREAM_MESSAGES],
                ref_template="#/components/schemas/{model}",
            )
            schema["components"]["schemas"] |= definitions["$defs"]
            app.openapi_schema = schema
        return app.openapi_schema

    app.openapi = build


def write_specs(directory: Path) -> None:
    from fleet.api.apps import create_supervisor_app, create_warehouse_app

    settings = Settings(
        access_token=SecretStr("openapi-export"),
        _env_file=None,  # pyright: ignore[reportCallIssue]
    )
    apps = {
        "supervisor": create_supervisor_app(settings),
        "warehouse": create_warehouse_app(settings),
    }
    directory.mkdir(parents=True, exist_ok=True)
    for service, app in apps.items():
        text = json.dumps(app.openapi(), indent=2, sort_keys=True) + "\n"
        (directory / f"{service}.json").write_text(text, encoding="utf-8")
