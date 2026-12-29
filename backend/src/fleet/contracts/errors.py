from pydantic import Field

from fleet.contracts.base import Contract

SNAKE_CASE = r"^[a-z][a-z0-9]*(_[a-z0-9]+)*$"


class ErrorDetail(Contract):
    field: str
    message: str


class ErrorBody(Contract):
    code: str = Field(pattern=SNAKE_CASE)
    message: str
    details: list[ErrorDetail] = Field(default_factory=list[ErrorDetail])


class ErrorResponse(Contract):
    error: ErrorBody
