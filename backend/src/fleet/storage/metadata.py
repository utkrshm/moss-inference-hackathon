import aiosqlite

from fleet.storage.database import transaction


async def get_metadata(db: aiosqlite.Connection, key: str) -> str | None:
    async with db.execute("SELECT value FROM service_metadata WHERE key = ?", (key,)) as cursor:
        row = await cursor.fetchone()
    return str(row[0]) if row is not None else None


async def set_metadata(db: aiosqlite.Connection, key: str, value: str) -> None:
    async with (
        transaction(db),
        db.execute(
            "INSERT INTO service_metadata (key, value) VALUES (?, ?) "
            "ON CONFLICT(key) DO UPDATE SET value = excluded.value",
            (key, value),
        ),
    ):
        pass
