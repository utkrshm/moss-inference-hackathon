from typing import Literal

from pydantic import Field

from fleet.contracts.base import Contract

ServiceName = Literal["warehouse", "supervisor"]


class Health(Contract):
    status: Literal["ok"] = "ok"


class ServiceStatus(Contract):
    service: ServiceName
    status: Literal["ok"] = "ok"
    mode: Literal["scaffold"] = "scaffold"
    version: str


class ServiceStatusMessage(Contract):
    type: Literal["service.status"] = "service.status"
    seq: int = Field(ge=0)
    payload: ServiceStatus
