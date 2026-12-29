from typing import Any

import pytest
import schemathesis
from credentials import bearer
from hypothesis import settings as hypothesis_settings
from openapi_specs import read_spec
from schemathesis import Case
from schemathesis.specs.openapi.schemas import OpenApiSchema

from fleet.api.apps import create_supervisor_app, create_warehouse_app
from fleet.config import Settings
from fleet.contracts.status import ServiceName


@pytest.fixture
def api_schema(service: ServiceName, settings: Settings) -> OpenApiSchema:
    factory = create_supervisor_app if service == "supervisor" else create_warehouse_app
    app = factory(settings)
    spec = read_spec(service)
    app.add_api_route("/openapi.json", lambda: spec, include_in_schema=False)
    return schemathesis.openapi.from_asgi("/openapi.json", app)


schema = schemathesis.pytest.from_fixture("api_schema")


@schema.parametrize()  # pyright: ignore[reportUnknownMemberType, reportUntypedFunctionDecorator]
@hypothesis_settings(derandomize=True, max_examples=25, deadline=None)
def test_api_contract(case: Case[Any]) -> None:
    case.call_and_validate(headers=bearer())  # pyright: ignore[reportUnknownMemberType]
