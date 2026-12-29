import re
import sqlite3
from collections.abc import Iterator, Sequence
from dataclasses import dataclass
from hashlib import sha256
from pathlib import Path

import aiosqlite

from fleet.storage.database import transaction

_NAME = re.compile(r"([0-9]{4})_([a-z][a-z0-9_]*)\.sql")
_TRANSACTION_CONTROL = re.compile(
    r"\A(?:\s|--[^\n]*(?:\n|$)|/\*.*?\*/)*"
    r"(?:BEGIN|COMMIT|END|ROLLBACK|SAVEPOINT|RELEASE)\b",
    re.IGNORECASE | re.DOTALL,
)


class MigrationError(RuntimeError):
    pass


@dataclass(frozen=True, slots=True)
class Migration:
    version: int
    name: str
    sql: str
    checksum: str

    @classmethod
    def from_sql(cls, version: int, name: str, sql: str) -> "Migration":
        return cls(version, name, sql, sha256(sql.encode()).hexdigest())


def _validate(migrations: Sequence[Migration]) -> None:
    versions = [migration.version for migration in migrations]
    if len(set(versions)) != len(versions):
        raise MigrationError("Migration set contains duplicate versions.")
    if versions != list(range(1, len(versions) + 1)):
        raise MigrationError("Migration versions contain a gap or are out of order.")


def load_migrations(directory: Path | None = None) -> list[Migration]:
    directory = directory if directory is not None else Path(__file__).with_name("sql")
    migrations: list[Migration] = []
    for path in sorted(directory.glob("*.sql")):
        match = _NAME.fullmatch(path.name)
        if match is None:
            raise MigrationError("Invalid migration filename.")
        migrations.append(
            Migration.from_sql(int(match[1]), match[2], path.read_text(encoding="utf-8"))
        )
    _validate(migrations)
    return migrations


def _statements(sql: str) -> Iterator[str]:
    start = 0
    for end, character in enumerate(sql, 1):
        if character == ";" and sqlite3.complete_statement(sql[start:end]):
            yield sql[start:end]
            start = end
    if sql[start:].strip():
        yield sql[start:]


async def _apply(db: aiosqlite.Connection, migration: Migration) -> None:
    try:
        async with transaction(db):
            for statement in _statements(migration.sql):
                if _TRANSACTION_CONTROL.match(statement):
                    raise MigrationError("Migration files cannot control transactions.")
                async with db.execute(statement):
                    pass
            async with db.execute(
                "INSERT INTO schema_migrations (version, name, checksum) VALUES (?, ?, ?)",
                (migration.version, migration.name, migration.checksum),
            ):
                pass
    except (aiosqlite.Error, MigrationError) as exc:
        raise MigrationError(f"Migration {migration.version} ({migration.name}) failed.") from exc


async def apply_migrations(
    db: aiosqlite.Connection, migrations: Sequence[Migration] | None = None
) -> list[int]:
    migrations = load_migrations() if migrations is None else migrations
    _validate(migrations)
    async with db.execute(
        "CREATE TABLE IF NOT EXISTS schema_migrations ("
        "version INTEGER PRIMARY KEY, name TEXT NOT NULL, checksum TEXT NOT NULL)"
    ):
        pass
    async with db.execute(
        "SELECT version, name, checksum FROM schema_migrations ORDER BY version"
    ) as cursor:
        applied = [row async for row in cursor]
    if applied and int(applied[-1][0]) > len(migrations):
        raise MigrationError("Database schema is newer than this code.")
    for version, name, checksum in applied:
        migration = migrations[int(version) - 1]
        if migration.name != name or migration.checksum != checksum:
            raise MigrationError(f"Applied migration {version} changed.")
    applied_versions = {int(row[0]) for row in applied}
    pending: list[int] = []
    for migration in migrations:
        if migration.version not in applied_versions:
            await _apply(db, migration)
            pending.append(migration.version)
    return pending
