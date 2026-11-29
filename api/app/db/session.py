"""Підключення до БД і сесія на кожен запит."""

from collections.abc import AsyncIterator
from typing import Any

from sqlalchemy import event
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine

from app.core.config import settings

_pool_options = (
    {} if settings.is_sqlite else {"pool_size": settings.db_pool_size, "max_overflow": settings.db_max_overflow}
)
engine = create_async_engine(settings.database_url, pool_pre_ping=True, **_pool_options)

if settings.is_sqlite:
    # SQLite за замовчуванням не перевіряє зовнішні ключі.
    @event.listens_for(engine.sync_engine, "connect")
    def _sqlite_fk(dbapi_conn: Any, _record: Any) -> None:
        cur = dbapi_conn.cursor()
        cur.execute("PRAGMA foreign_keys=ON")
        cur.close()


SessionLocal = async_sessionmaker(engine, expire_on_commit=False)


async def get_session() -> AsyncIterator[AsyncSession]:
    """Сесія на запит. Зміни фіксують репозиторії явним commit() — до того, як відповідь піде клієнту.
    Незафіксоване (наприклад, після помилки) відкочується при закритті сесії."""
    async with SessionLocal() as session:
        yield session
