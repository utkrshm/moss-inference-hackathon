from collections.abc import Mapping
from typing import cast

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from starlette.exceptions import HTTPException
from starlette.responses import JSONResponse

from fleet.contracts.errors import ErrorBody, ErrorDetail, ErrorResponse

_ERRORS = {
    401: ("unauthorized", "Authentication required."),
    404: ("not_found", "Resource not found."),
    405: ("method_not_allowed", "Method not allowed."),
    422: ("validation_error", "Request validation failed."),
    500: ("internal_error", "An internal error occurred."),
}


def _response(
    status: int,
    *,
    details: list[ErrorDetail] | None = None,
    headers: Mapping[str, str] | None = None,
) -> JSONResponse:
    code, message = _ERRORS.get(status, ("http_error", "Request failed."))
    body = ErrorResponse(
        error=ErrorBody(code=code, message=message, details=details if details is not None else [])
    )
    return JSONResponse(body.model_dump(mode="json"), status_code=status, headers=headers)


async def _http_error(request: Request, exc: Exception) -> JSONResponse:
    error = cast(HTTPException, exc)
    return _response(error.status_code, headers=error.headers)


async def _validation_error(request: Request, exc: Exception) -> JSONResponse:
    error = cast(RequestValidationError, exc)
    details = [
        ErrorDetail(field=".".join(str(part) for part in item["loc"]), message="Invalid value.")
        for item in error.errors()
    ]
    return _response(422, details=details)


async def _internal_error(request: Request, exc: Exception) -> JSONResponse:
    return _response(500)


def install_error_handlers(app: FastAPI) -> None:
    app.add_exception_handler(HTTPException, _http_error)
    app.add_exception_handler(RequestValidationError, _validation_error)
    app.add_exception_handler(Exception, _internal_error)
