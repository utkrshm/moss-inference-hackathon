import json

import pytest

from fleet.contracts.schema import main


def test_export_is_deterministic_and_covers_the_wire_contracts(
    capsys: pytest.CaptureFixture[str],
) -> None:
    main()
    first = capsys.readouterr()
    main()
    second = capsys.readouterr()
    assert first.out == second.out
    assert first.err == second.err == ""
    schema = json.loads(first.out)
    assert schema["anyOf"] == [
        {"$ref": "#/$defs/ServiceStatus"},
        {"$ref": "#/$defs/ServiceStatusMessage"},
        {"$ref": "#/$defs/ErrorResponse"},
    ]
    definitions = schema["$defs"]
    assert set(definitions["ServiceStatus"]["required"]) == {"service", "status", "mode", "version"}
    assert set(definitions["ServiceStatusMessage"]["required"]) == {"type", "seq", "payload"}
    assert definitions["ErrorResponse"]["properties"]["error"] == {"$ref": "#/$defs/ErrorBody"}
