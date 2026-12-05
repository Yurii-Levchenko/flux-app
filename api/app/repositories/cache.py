"""Сховище постійного кешу в Postgres (cache_entries). Помилки БД не ламають запит: кеш — лише прискорення."""

import asyncio
import logging
from collections.abc import Callable
from datetime import UTC, datetime

from sqlalchemy import select
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.dialects.sqlite import insert as sqlite_insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.models import CacheEntry

log = logging.getLogger(__name__)


class DbCacheStore:
    def __init__(self, session_factory: Callable[[], AsyncSession]) -> None:
        self._sessions = session_factory
        self._pending: set[asyncio.Task[None]] = set()

    async def load(self, namespace: str, key: str) -> tuple[str, datetime] | None:
        """(JSON, коли взяли з джерела) або None — запису немає чи БД недоступна."""
        try:
            async with self._sessions() as session:
                row = (
                    await session.execute(
                        select(CacheEntry.value, CacheEntry.fetched_at).where(
                            CacheEntry.namespace == namespace, CacheEntry.key == key
                        )
                    )
                ).first()
        except Exception:
            log.warning("cache read failed: %s/%s", namespace, key, exc_info=True)
            return None
        if row is None:
            return None
        value, fetched_at = row
        # SQLite не зберігає часовий пояс; пишемо завжди UTC.
        return value, fetched_at if fetched_at.tzinfo else fetched_at.replace(tzinfo=UTC)

    async def save(self, namespace: str, key: str, value: str, fetched_at: datetime) -> None:
        try:
            async with self._sessions() as session:
                dialect = session.bind.dialect.name
                insert = pg_insert if dialect == "postgresql" else sqlite_insert
                stmt = insert(CacheEntry).values(namespace=namespace, key=key, value=value, fetched_at=fetched_at)
                stmt = stmt.on_conflict_do_update(
                    index_elements=[CacheEntry.namespace, CacheEntry.key],
                    set_={"value": stmt.excluded.value, "fetched_at": stmt.excluded.fetched_at},
                )
                await session.execute(stmt)
                await session.commit()
        except Exception:
            log.warning("cache write failed: %s/%s", namespace, key, exc_info=True)

    def save_later(self, namespace: str, key: str, value: str, fetched_at: datetime) -> None:
        """Запис у фоні: для `set()`, який викликають синхронно (напр. 100 цін зі сторінки сету)."""
        task = asyncio.get_running_loop().create_task(self.save(namespace, key, value, fetched_at))
        self._pending.add(task)
        task.add_done_callback(self._pending.discard)

    async def drain(self) -> None:
        """Дочекатися фонових записів (зупинка сервера, тести)."""
        while self._pending:
            await asyncio.gather(*list(self._pending))
