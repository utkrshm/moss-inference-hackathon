import argparse
from collections.abc import Sequence

import uvicorn

from fleet.api.apps import create_supervisor_app, create_warehouse_app
from fleet.config import (
    DEFAULT_HOST,
    SUPERVISOR_PORT,
    WAREHOUSE_PORT,
    ConfigurationError,
    load_settings,
)


def _port(value: str) -> int:
    try:
        port = int(value)
    except ValueError:
        raise argparse.ArgumentTypeError("port must be an integer") from None
    if not 1 <= port <= 65535:
        raise argparse.ArgumentTypeError("port must be between 1 and 65535")
    return port


def main(argv: Sequence[str] | None = None) -> None:
    parser = argparse.ArgumentParser(prog="fleet")
    commands = parser.add_subparsers(dest="command", required=True)
    for command, port in (("sim", WAREHOUSE_PORT), ("supervisor", SUPERVISOR_PORT)):
        subcommand = commands.add_parser(command)
        subcommand.add_argument("--host", default=DEFAULT_HOST)
        subcommand.add_argument("--port", type=_port, default=port)
    args = parser.parse_args(argv)
    try:
        settings = load_settings()
    except ConfigurationError as exc:
        parser.error(str(exc))
    factory = create_warehouse_app if args.command == "sim" else create_supervisor_app
    uvicorn.run(factory(settings), host=args.host, port=args.port, access_log=False)
