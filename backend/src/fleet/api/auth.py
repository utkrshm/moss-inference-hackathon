from collections.abc import Awaitable, Callable
from secrets import compare_digest
from typing import Annotated

from fastapi import Depends, HTTPException
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from fastapi.security.utils import get_authorization_scheme_param
from pydantic import SecretStr

_BEARER = HTTPBearer(auto_error=False, scheme_name="AccessToken")


def _matches(credentials: str, token: SecretStr) -> bool:
    return bool(credentials) and compare_digest(
        credentials.encode(), token.get_secret_value().encode()
    )


def is_authorized(authorization: str | None, token: SecretStr) -> bool:
    scheme, credentials = get_authorization_scheme_param(authorization)
    return scheme.lower() == "bearer" and _matches(credentials, token)


def bearer_auth(
    token: SecretStr,
) -> Callable[[HTTPAuthorizationCredentials | None], Awaitable[None]]:
    async def require_auth(
        credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(_BEARER)],
    ) -> None:
        if credentials is None or not _matches(credentials.credentials, token):
            raise HTTPException(
                status_code=401,
                detail="Authentication required.",
                headers={"WWW-Authenticate": "Bearer"},
            )

    return require_auth
