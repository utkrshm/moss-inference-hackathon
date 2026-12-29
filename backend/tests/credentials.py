from base64 import b64encode
from secrets import token_urlsafe

TOKEN = token_urlsafe()
WRONG_TOKEN = token_urlsafe()


def bearer(token: str = TOKEN) -> dict[str, str]:
    return {"Authorization": f"Bearer {token}"}


BAD_HEADERS: dict[str, dict[str, str]] = {
    "missing": {},
    "wrong": bearer(WRONG_TOKEN),
    "empty": bearer(""),
    "no-token": {"Authorization": "Bearer"},
    "wrong-scheme": {"Authorization": f"Basic {b64encode(TOKEN.encode()).decode()}"},
    "no-scheme": {"Authorization": TOKEN},
    "trailing-part": bearer(f"{TOKEN} extra"),
}
