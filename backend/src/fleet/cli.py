from collections.abc import Sequence
from pathlib import Path
from typing import Annotated

import typer
import uvicorn
from fastapi import FastAPI

from fleet.api.apps import create_supervisor_app, create_warehouse_app
from fleet.api.openapi import write_specs
from fleet.config import (
    DEFAULT_HOST,
    SUPERVISOR_PORT,
    WAREHOUSE_PORT,
    ConfigurationError,
    Settings,
    load_settings,
)
from fleet.storage.schema import alembic_config, new_revision

app = typer.Typer(no_args_is_help=False, add_completion=False)
db_app = typer.Typer(no_args_is_help=True, add_completion=False, help="Database tools.")
app.add_typer(db_app, name="db")

Host = Annotated[str, typer.Option()]
PortOption = Annotated[int, typer.Option(min=1, max=65535)]


def _settings() -> Settings:
    try:
        return load_settings()
    except ConfigurationError as exc:
        typer.echo(str(exc), err=True)
        raise typer.Exit(code=2) from None


def _serve(application: FastAPI, host: str, port: int) -> None:
    uvicorn.run(application, host=host, port=port, access_log=False)


@app.command()
def sim(host: Host = DEFAULT_HOST, port: PortOption = WAREHOUSE_PORT) -> None:
    """Run the warehouse process."""
    _serve(create_warehouse_app(_settings()), host, port)


@app.command()
def supervisor(host: Host = DEFAULT_HOST, port: PortOption = SUPERVISOR_PORT) -> None:
    """Run the supervisor process."""
    _serve(create_supervisor_app(_settings()), host, port)


@app.command()
def openapi(directory: Path) -> None:
    """Write the OpenAPI document of each service into DIRECTORY."""
    write_specs(directory)


@db_app.command()
def new(name: str) -> None:
    """Create an empty migration revision."""
    try:
        path = new_revision(alembic_config(Path("unused.db")), name)
    except ValueError as exc:
        raise typer.BadParameter(str(exc)) from None
    typer.echo(path)


def main(argv: Sequence[str] | None = None) -> None:
    app(args=argv, prog_name="fleet")
