from collections.abc import AsyncGenerator
from contextlib import asynccontextmanager
from pathlib import Path

import aiosqlite


@asynccontextmanager
async def open_database(path: Path) -> AsyncGenerator[aiosqlite.Connection, None]:
    path.parent.mkdir(parents=True, exist_ok=True)
    async with aiosqlite.connect(path, isolation_level=None) as db:
        async with db.execute("PRAGMA journal_mode = WAL"):
            pass
        async with db.execute("PRAGMA foreign_keys = ON"):
            pass
        yield db


@asynccontextmanager
async def transaction(db: aiosqlite.Connection) -> AsyncGenerator[None, None]:
    async with db.execute("BEGIN IMMEDIATE"):
        pass
    try:
        yield
        await db.commit()
    except BaseException:
        await db.rollback()
        raise
