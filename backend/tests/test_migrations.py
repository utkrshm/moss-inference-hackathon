from pathlib import Path

import aiosqlite
import pytest

from fleet.storage.database import open_database
from fleet.storage.migrations import (
    Migration,
    MigrationError,
    apply_migrations,
    load_migrations,
)


def migration(version: int, sql: str, name: str = "step") -> Migration:
    return Migration.from_sql(version, name, sql)


async def tables(db: aiosqlite.Connection) -> set[str]:
    async with db.execute(
        "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'"
    ) as cursor:
        return {row[0] async for row in cursor}


async def applied_versions(db: aiosqlite.Connection) -> list[int]:
    async with db.execute("SELECT version FROM schema_migrations ORDER BY version") as cursor:
        return [row[0] async for row in cursor]


def test_packaged_migrations_are_numbered_from_one_without_gaps():
    migrations = load_migrations()
    assert [m.version for m in migrations] == list(range(1, len(migrations) + 1))
    assert migrations


async def test_fresh_database_gets_every_packaged_migration(tmp_path: Path):
    async with open_database(tmp_path / "fleet.db") as db:
        applied = await apply_migrations(db)
        assert applied == [m.version for m in load_migrations()]
        assert await applied_versions(db) == applied
        assert {"schema_migrations", "service_metadata"} <= await tables(db)


async def test_reopen_applies_nothing_and_keeps_data(tmp_path: Path):
    path = tmp_path / "fleet.db"
    async with open_database(path) as db:
        await apply_migrations(db)
        await db.execute("INSERT INTO service_metadata VALUES ('k', 'v')")
        await db.commit()
    async with open_database(path) as db:
        assert await apply_migrations(db) == []
        async with db.execute("SELECT value FROM service_metadata WHERE key = 'k'") as cursor:
            assert await cursor.fetchone() == ("v",)


async def test_only_pending_migrations_run_on_an_existing_database(tmp_path: Path):
    first = migration(1, "CREATE TABLE one (id INTEGER PRIMARY KEY);", "one")
    second = migration(2, "CREATE TABLE two (id INTEGER PRIMARY KEY);", "two")
    async with open_database(tmp_path / "fleet.db") as db:
        assert await apply_migrations(db, [first]) == [1]
        assert await apply_migrations(db, [first, second]) == [2]
        assert await applied_versions(db) == [1, 2]


async def test_failing_migration_rolls_back_all_of_its_statements(tmp_path: Path):
    good = migration(1, "CREATE TABLE one (id INTEGER PRIMARY KEY);", "one")
    bad = migration(
        2,
        "CREATE TABLE two (id INTEGER PRIMARY KEY);\n"
        "INSERT INTO two VALUES (1);\n"
        "INSERT INTO missing_table VALUES (1);\n",
        "bad",
    )
    async with open_database(tmp_path / "fleet.db") as db:
        with pytest.raises(MigrationError, match=r"2 \(bad\)") as raised:
            await apply_migrations(db, [good, bad])
        assert isinstance(raised.value.__cause__, aiosqlite.OperationalError)
        assert not db.in_transaction
        assert await tables(db) == {"schema_migrations", "one"}
        assert await applied_versions(db) == [1]


async def test_database_is_usable_after_a_failed_migration_and_retry_succeeds(tmp_path: Path):
    path = tmp_path / "fleet.db"
    bad = migration(1, "CREATE TABLE t (id INTEGER); SELECT * FROM nowhere;", "bad")
    fixed = migration(1, "CREATE TABLE t (id INTEGER);", "bad")
    async with open_database(path) as db:
        with pytest.raises(MigrationError):
            await apply_migrations(db, [bad])
    async with open_database(path) as db:
        assert await apply_migrations(db, [fixed]) == [1]
        assert "t" in await tables(db)


async def test_semicolons_in_literals_and_trigger_bodies_do_not_split_statements(tmp_path: Path):
    step = migration(
        1,
        "CREATE TABLE source (value TEXT);"
        "CREATE TABLE audit (value TEXT);"
        "CREATE TRIGGER copied AFTER INSERT ON source BEGIN "
        "INSERT INTO audit VALUES (NEW.value);"
        "INSERT INTO audit VALUES ('literal;semicolon');"
        "END;"
        "INSERT INTO source VALUES ('a;b');",
    )
    async with open_database(tmp_path / "fleet.db") as db:
        assert await apply_migrations(db, [step]) == [1]
        async with db.execute("SELECT value FROM audit ORDER BY rowid") as cursor:
            assert await cursor.fetchall() == [("a;b",), ("literal;semicolon",)]


async def test_transaction_control_cannot_commit_a_partial_migration(tmp_path: Path):
    step = migration(1, "CREATE TABLE partial (id INTEGER); /* comment */ COMMIT;")
    async with open_database(tmp_path / "fleet.db") as db:
        with pytest.raises(MigrationError):
            await apply_migrations(db, [step])
        assert await tables(db) == {"schema_migrations"}
        assert await applied_versions(db) == []


async def test_changed_applied_migration_is_detected(tmp_path: Path):
    original = migration(1, "CREATE TABLE t (id INTEGER);", "t")
    edited = migration(1, "CREATE TABLE t (id INTEGER, extra TEXT);", "t")
    async with open_database(tmp_path / "fleet.db") as db:
        await apply_migrations(db, [original])
        with pytest.raises(MigrationError, match="changed"):
            await apply_migrations(db, [edited])


async def test_database_newer_than_code_is_refused(tmp_path: Path):
    first = migration(1, "CREATE TABLE one (id INTEGER);", "one")
    second = migration(2, "CREATE TABLE two (id INTEGER);", "two")
    async with open_database(tmp_path / "fleet.db") as db:
        await apply_migrations(db, [first, second])
        with pytest.raises(MigrationError, match="newer"):
            await apply_migrations(db, [first])


def write(directory: Path, name: str, sql: str = "SELECT 1;") -> None:
    (directory / name).write_text(sql)


def test_loader_orders_by_version_and_ignores_other_files(tmp_path: Path):
    write(tmp_path, "0002_second.sql")
    write(tmp_path, "0001_first.sql")
    (tmp_path / "README.txt").write_text("not a migration")
    assert [(m.version, m.name) for m in load_migrations(tmp_path)] == [
        (1, "first"),
        (2, "second"),
    ]


@pytest.mark.parametrize(
    ("files", "message"),
    [
        (["1_short.sql"], "name"),
        (["0001_Upper.sql"], "name"),
        (["0001_a.sql", "0001_b.sql"], "duplicate"),
        (["0001_a.sql", "0003_c.sql"], "gap"),
        (["0002_b.sql"], "gap"),
    ],
    ids=["unpadded", "uppercase", "duplicate", "gap", "starts-at-two"],
)
def test_loader_rejects_malformed_sets(tmp_path: Path, files: list[str], message: str):
    for name in files:
        write(tmp_path, name)
    with pytest.raises(MigrationError, match=message):
        load_migrations(tmp_path)
