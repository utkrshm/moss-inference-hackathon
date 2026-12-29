from collections.abc import Awaitable, Callable
from secrets import compare_digest

from fastapi import HTTPException, Request
from pydantic import SecretStr


def is_authorized(authorization: str | None, token: SecretStr) -> bool:
    parts = (authorization or "").split()
    if len(parts) != 2 or parts[0].lower() != "bearer":
        return False
    return compare_digest(parts[1].encode(), token.get_secret_value().encode())


def bearer_auth(token: SecretStr) -> Callable[[Request], Awaitable[None]]:
    async def require_auth(request: Request) -> None:
        if not is_authorized(request.headers.get("authorization"), token):
            raise HTTPException(
                status_code=401,
                detail="Authentication required.",
                headers={"WWW-Authenticate": "Bearer"},
            )

    return require_auth
