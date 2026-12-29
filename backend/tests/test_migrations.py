import asyncio
import shutil
import sqlite3
from contextlib import closing
from pathlib import Path

import pytest
from alembic import command
from alembic.config import Config
from alembic.script import ScriptDirectory
from alembic.util import CommandError
from sqlalchemy.exc import IntegrityError, OperationalError

from fleet.storage.schema import alembic_config, new_revision, upgrade_database


def tables(path: Path) -> set[str]:
    with closing(sqlite3.connect(path)) as db:
        rows = db.execute(
            "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'"
        )
        return {row[0] for row in rows}


def version(path: Path) -> str | None:
    with closing(sqlite3.connect(path)) as db:
        row = db.execute("SELECT version_num FROM alembic_version").fetchone()
    return row[0] if row else None


def script_directory(tmp_path: Path) -> Path:
    """A copy of the packaged environment with no revisions."""
    directory = tmp_path / "scripts"
    (directory / "versions").mkdir(parents=True)
    packaged = Path(ScriptDirectory.from_config(alembic_config(tmp_path / "fleet.db")).dir)
    for name in ("env.py", "script.py.mako"):
        shutil.copy(packaged / name, directory / name)
    return directory


def write_revision(directory: Path, rev: str, down: str | None, *statements: str) -> None:
    (directory / "versions" / f"{rev}_step.py").write_text(
        "from alembic import op\n"
        f"revision = {rev!r}\n"
        f"down_revision = {down!r}\n"
        "def upgrade() -> None:\n" + "".join(f"    op.execute({sql!r})\n" for sql in statements)
    )


async def test_fresh_database_gets_the_schema_and_its_version(tmp_path: Path):
    path = tmp_path / "data" / "fleet.db"
    await upgrade_database(path)
    assert {"service_metadata", "alembic_version"} <= tables(path)
    assert version(path) == "0001"


async def test_upgrading_again_keeps_the_data(tmp_path: Path):
    path = tmp_path / "fleet.db"
    await upgrade_database(path)
    with closing(sqlite3.connect(path)) as db, db:
        db.execute("INSERT INTO service_metadata VALUES ('k', 'v')")
    await upgrade_database(path)
    with closing(sqlite3.connect(path)) as db:
        assert db.execute("SELECT value FROM service_metadata").fetchall() == [("v",)]


async def test_failing_revision_rolls_back_and_a_fixed_retry_succeeds(tmp_path: Path):
    directory = script_directory(tmp_path)
    path = tmp_path / "fleet.db"
    config = alembic_config(path, str(directory))
    write_revision(directory, "0001", None, "CREATE TABLE a (id INTEGER)")
    write_revision(directory, "0002", "0001", "CREATE TABLE b (id INTEGER)", "NOT SQL")
    with pytest.raises(OperationalError, match="syntax error"):
        await upgrade_with(config)
    assert "b" not in tables(path)
    assert version(path) == "0001"
    write_revision(directory, "0002", "0001", "CREATE TABLE b (id INTEGER)")
    await upgrade_with(config)
    assert {"a", "b"} <= tables(path)
    assert version(path) == "0002"


async def test_migration_rejects_a_missing_foreign_key(tmp_path: Path) -> None:
    directory = script_directory(tmp_path)
    write_revision(
        directory,
        "0001",
        None,
        "CREATE TABLE parent (id INTEGER PRIMARY KEY)",
        "CREATE TABLE child (parent_id INTEGER REFERENCES parent(id))",
        "INSERT INTO child VALUES (1)",
    )
    config = alembic_config(tmp_path / "fleet.db", str(directory))
    with pytest.raises(IntegrityError, match="FOREIGN KEY constraint failed"):
        await upgrade_with(config)


async def upgrade_with(config: Config) -> None:
    await asyncio.to_thread(command.upgrade, config, "head")


async def test_database_with_an_unknown_revision_is_refused(tmp_path: Path):
    path = tmp_path / "fleet.db"
    await upgrade_database(path)
    with closing(sqlite3.connect(path)) as db, db:
        db.execute("UPDATE alembic_version SET version_num = '9999'")
    with pytest.raises(CommandError, match="9999"):
        await upgrade_database(path)


def test_packaged_revisions_form_one_numbered_chain():
    script = ScriptDirectory.from_config(alembic_config(Path("unused.db")))
    assert len(script.get_heads()) == 1
    revisions = list(reversed(list(script.walk_revisions())))
    assert [r.revision for r in revisions] == [f"{n:04d}" for n in range(1, len(revisions) + 1)]
    assert [r.down_revision for r in revisions] == [None, *[r.revision for r in revisions[:-1]]]


def test_new_revision_continues_the_numbering_and_rejects_bad_names(tmp_path: Path):
    directory = script_directory(tmp_path)
    write_revision(directory, "0001", None, "SELECT 1")
    config = alembic_config(tmp_path / "fleet.db", str(directory))
    created = new_revision(config, "add_things")
    assert created == directory / "versions" / "0002_add_things.py"
    assert ScriptDirectory.from_config(config).get_current_head() == "0002"
    with pytest.raises(ValueError, match="snake_case"):
        new_revision(config, "Bad-Name")
