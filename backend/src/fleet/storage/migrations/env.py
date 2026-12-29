from sqlite3 import Connection

from alembic import context
from sqlalchemy import create_engine, event
from sqlalchemy.pool import ConnectionPoolEntry, NullPool

if context.is_offline_mode():
    raise RuntimeError("Offline migrations are not supported.")

engine = create_engine(
    context.config.get_main_option("sqlalchemy.url", ""),
    poolclass=NullPool,
    connect_args={"autocommit": False},
)


@event.listens_for(engine, "connect")
def enable_foreign_keys(db: Connection, _record: ConnectionPoolEntry) -> None:
    # SQLite only accepts this PRAGMA outside a transaction.
    db.autocommit = True
    db.execute("PRAGMA foreign_keys = ON").close()
    db.autocommit = False


with engine.connect() as connection:
    context.configure(
        connection=connection,
        target_metadata=None,
        transaction_per_migration=True,
    )
    with context.begin_transaction():
        context.run_migrations()
