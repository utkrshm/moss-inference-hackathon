from typing import Literal

from pydantic import Field

from fleet.contracts.base import Contract

ServiceName = Literal["warehouse", "supervisor"]


class Health(Contract):
    status: Literal["ok"]


class ServiceStatus(Contract):
    service: ServiceName
    status: Literal["ok"]
    mode: Literal["scaffold"]
    version: str = Field(pattern=r"\S")


class ServiceStatusMessage(Contract):
    type: Literal["service.status"]
    seq: int = Field(ge=0)
    payload: ServiceStatus
