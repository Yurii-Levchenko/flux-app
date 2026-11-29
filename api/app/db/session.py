"""Підключення до БД і сесія на кожен запит."""

from collections.abc import AsyncIterator
from typing import Any

from sqlalchemy import event
from sqlalchemy.ext.asyncio import AsyncEngine, AsyncSession, async_sessionmaker, create_async_engine
from sqlalchemy.pool import NullPool

from app.core.config import Settings, settings


def engine_options(cfg: Settings = settings) -> dict[str, Any]:
    if cfg.is_sqlite:
        return {}
    options: dict[str, Any] = {"pool_size": cfg.db_pool_size, "max_overflow": cfg.db_max_overflow}
    if cfg.db_null_pool:
        options = {"poolclass": NullPool}
    connect_args: dict[str, Any] = {}
    if cfg.use_database_ssl:
        connect_args["ssl"] = "require"  # шифрування з'єднання з Postgres (OWASP A04)
    if cfg.database_pgbouncer:
        connect_args["statement_cache_size"] = 0  # PgBouncer у transaction mode не тримає prepared statements
    options["connect_args"] = connect_args
    return options


def make_engine(url: str | None = None, **overrides: Any) -> AsyncEngine:
    """Єдиний спосіб створити рушій: застосунок, скрипти й тести поводяться однаково."""
    url = url or settings.database_url
    new_engine = create_async_engine(url, pool_pre_ping=True, **{**engine_options(), **overrides})
    if url.startswith("sqlite"):
        # SQLite за замовчуванням не перевіряє зовнішні ключі (а з ними — каскадне видалення).
        @event.listens_for(new_engine.sync_engine, "connect")
        def _sqlite_fk(dbapi_conn: Any, _record: Any) -> None:
            cur = dbapi_conn.cursor()
            cur.execute("PRAGMA foreign_keys=ON")
            cur.close()

    return new_engine


engine = make_engine()
SessionLocal = async_sessionmaker(engine, expire_on_commit=False)


async def get_session() -> AsyncIterator[AsyncSession]:
    """Сесія на запит. Зміни фіксують репозиторії явним commit() — до того, як відповідь піде клієнту.
    Незафіксоване (наприклад, після помилки) відкочується при закритті сесії."""
    async with SessionLocal() as session:
        yield session
