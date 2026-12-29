from pathlib import Path

import aiosqlite
import pytest

from fleet.storage.database import open_database, transaction
from fleet.storage.metadata import get_metadata, set_metadata
from fleet.storage.migrations import apply_migrations


async def test_open_creates_parent_directories_and_enables_pragmas(tmp_path: Path):
    path = tmp_path / "nested" / "dir" / "fleet.db"
    async with open_database(path) as db:
        async with db.execute("PRAGMA foreign_keys") as cursor:
            assert await cursor.fetchone() == (1,)
        async with db.execute("PRAGMA journal_mode") as cursor:
            assert await cursor.fetchone() == ("wal",)
    assert path.exists()


async def test_metadata_is_durable_across_reopen(tmp_path: Path):
    path = tmp_path / "fleet.db"
    async with open_database(path) as db:
        await apply_migrations(db)
        await set_metadata(db, "greeting", "hello")
        await set_metadata(db, "greeting", "hello again")
    async with open_database(path) as db:
        await apply_migrations(db)
        assert await get_metadata(db, "greeting") == "hello again"
        assert await get_metadata(db, "missing") is None


async def test_failed_transaction_rolls_back_every_write(tmp_path: Path):
    async with open_database(tmp_path / "fleet.db") as db:
        await apply_migrations(db)
        await set_metadata(db, "kept", "yes")

        with pytest.raises(RuntimeError):
            async with transaction(db):
                await db.execute("INSERT INTO service_metadata VALUES ('lost', 'no')")
                await db.execute("UPDATE service_metadata SET value = 'changed' WHERE key = 'kept'")
                raise RuntimeError("abort")

        assert await get_metadata(db, "lost") is None
        assert await get_metadata(db, "kept") == "yes"
        assert not db.in_transaction


async def test_constraint_violation_inside_transaction_leaves_no_partial_write(tmp_path: Path):
    async with open_database(tmp_path / "fleet.db") as db:
        await apply_migrations(db)
        with pytest.raises(aiosqlite.IntegrityError):
            async with transaction(db):
                await db.execute("INSERT INTO service_metadata VALUES ('a', '1')")
                await db.execute("INSERT INTO service_metadata VALUES ('a', '2')")
        assert await get_metadata(db, "a") is None


async def test_committed_transaction_is_visible_to_a_second_connection(tmp_path: Path):
    path = tmp_path / "fleet.db"
    async with open_database(path) as writer:
        await apply_migrations(writer)
        async with transaction(writer):
            await writer.execute("INSERT INTO service_metadata VALUES ('shared', 'v')")
        async with open_database(path) as reader:
            assert await get_metadata(reader, "shared") == "v"
