import asyncio
import re
from pathlib import Path

from alembic import command
from alembic.config import Config
from alembic.script import Script, ScriptDirectory

SCRIPT_LOCATION = "fleet.storage:migrations"
_SLUG = re.compile(r"^[a-z][a-z0-9_]*$")


def alembic_config(database_path: Path, script_location: str = SCRIPT_LOCATION) -> Config:
    config = Config()
    config.set_main_option("script_location", script_location)
    config.set_main_option("sqlalchemy.url", f"sqlite:///{database_path}".replace("%", "%%"))
    config.set_main_option("file_template", "%%(rev)s_%%(slug)s")
    return config


async def upgrade_database(database_path: Path) -> None:
    database_path.parent.mkdir(parents=True, exist_ok=True)
    await asyncio.to_thread(command.upgrade, alembic_config(database_path), "head")


def new_revision(config: Config, slug: str) -> Path:
    if _SLUG.fullmatch(slug) is None:
        raise ValueError("Migration name must be snake_case.")
    count = len(list(ScriptDirectory.from_config(config).walk_revisions()))
    script = command.revision(config, message=slug, rev_id=f"{count + 1:04d}")
    if not isinstance(script, Script):
        raise RuntimeError("Alembic created no revision.")
    return Path(script.path)
