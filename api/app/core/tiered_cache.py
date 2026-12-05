"""Дворівневий кеш: пам'ять процесу (мікросекунди) + Postgres (переживає сон і перезапуск сервера на Render).

Як читаємо ключ:
1. є в пам'яті — віддаємо;
2. є в БД і свіже (молодше за TTL) — віддаємо й кладемо в пам'ять;
3. інакше йдемо в джерело і записуємо в обидва рівні;
4. джерело впало, а в БД є застаріле значення — віддаємо його (краще вчорашня ціна, ніж помилка)
   і тримаємо в пам'яті лише кілька хвилин, щоб скоро спробувати джерело знову.

Значення зберігаються як JSON через pydantic TypeAdapter: тип задає той, хто створює кеш.
"""

import logging
from collections.abc import Awaitable, Callable
from datetime import UTC, datetime, timedelta
from typing import Any, Protocol

from pydantic import TypeAdapter, ValidationError

from app.core.cache import Cache, TTLCache
from app.core.errors import AppError

STALE_RETRY_SECONDS = 300

log = logging.getLogger(__name__)


class CacheStore(Protocol):
    async def load(self, namespace: str, key: str) -> tuple[str, datetime] | None: ...

    async def save(self, namespace: str, key: str, value: str, fetched_at: datetime) -> None: ...

    def save_later(self, namespace: str, key: str, value: str, fetched_at: datetime) -> None: ...


def utc_now() -> datetime:
    return datetime.now(UTC)


class TieredCache[V]:
    def __init__(
        self,
        store: CacheStore,
        namespace: str,
        value_type: Any,
        ttl_seconds: float,
        max_entries: int,
        *,
        now: Callable[[], datetime] = utc_now,
    ) -> None:
        self._store = store
        self._namespace = namespace
        self._adapter: TypeAdapter[V] = TypeAdapter(value_type)
        self._ttl = timedelta(seconds=ttl_seconds)
        self._memory: TTLCache[V] = TTLCache(ttl_seconds, max_entries)
        self._now = now
        self._stale: set[str] = set()

    def get(self, key: str) -> V | None:
        return self._memory.get(key)

    def set(self, key: str, value: V) -> None:
        self._memory.set(key, value)
        self._store.save_later(self._namespace, key, self._dump(value), self._now())

    async def get_or_load(self, key: str, loader: Callable[[], Awaitable[V]]) -> V:
        # Пам'ять також об'єднує одночасні запити: у БД і джерело піде один.
        value = await self._memory.get_or_load(key, lambda: self._load(key, loader))
        if key in self._stale:
            self._stale.discard(key)
            self._memory.set(key, value, ttl_seconds=STALE_RETRY_SECONDS)
        return value

    async def _load(self, key: str, loader: Callable[[], Awaitable[V]]) -> V:
        stored = await self._read(key)
        if stored is not None and self._now() - stored[1] < self._ttl:
            return stored[0]
        try:
            value = await loader()
        except AppError as e:
            if stored is None:
                raise
            log.warning("%s/%s: source failed (%s), serving cached from %s", self._namespace, key, e, stored[1])
            self._stale.add(key)
            return stored[0]
        await self._store.save(self._namespace, key, self._dump(value), self._now())
        return value

    async def _read(self, key: str) -> tuple[V, datetime] | None:
        found = await self._store.load(self._namespace, key)
        if found is None:
            return None
        try:
            return self._adapter.validate_json(found[0]), found[1]
        except ValidationError:  # формат значення змінився з новою версією — беремо з джерела заново
            return None

    def _dump(self, value: V) -> str:
        return self._adapter.dump_json(value).decode()


class PersistentCaches:
    """Фабрика кешів (CacheFactory): усі пишуть в одне сховище, кожен — у свій простір імен."""

    def __init__(self, store: CacheStore) -> None:
        self._store = store

    def __call__(self, name: str, value_type: Any, ttl_seconds: float, max_entries: int) -> Cache[Any]:
        return TieredCache[Any](self._store, name, value_type, ttl_seconds, max_entries)
