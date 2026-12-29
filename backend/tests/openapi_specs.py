import json
from pathlib import Path
from typing import Any

from fleet.contracts.status import ServiceName

SPEC_DIRECTORY = Path(__file__).resolve().parents[2] / "openapi"


def read_spec(service: ServiceName) -> dict[str, Any]:
    return json.loads((SPEC_DIRECTORY / f"{service}.json").read_text(encoding="utf-8"))
