import json
from pathlib import Path

from openapi_specs import read_spec

from fleet.api.openapi import write_specs
from fleet.contracts.status import ServiceName


def test_openapi_export_is_deterministic_and_matches_committed_spec(
    tmp_path: Path, service: ServiceName
) -> None:
    first = tmp_path / "first"
    second = tmp_path / "second"
    write_specs(first)
    write_specs(second)
    name = f"{service}.json"
    data = (first / name).read_bytes()
    assert data == (second / name).read_bytes()
    assert json.loads(data) == read_spec(service)


def test_openapi_declares_stream_schema_and_operation_security(service: ServiceName) -> None:
    spec = read_spec(service)
    assert "ServiceStatusMessage" in spec["components"]["schemas"]
    assert spec["paths"]["/api/status"]["get"]["security"] == [{"AccessToken": []}]
    assert spec["paths"]["/healthz"]["get"]["security"] == []
