"""Кеш у пам'яті з TTL і обмеженим розміром.

- Обмеження розміру (LRU) — пам'ять не росте без меж, скільки б карток не переглядали.
- `get_or_load` об'єднує одночасні запити одного ключа: 100 користувачів відкрили ту саму картку —
  у TCGdex піде один запит, а не 100.

Інтерфейс `AsyncCache` дозволяє пізніше підставити Redis (кілька інстансів сервера) без змін у сервісах.
"""

import asyncio
import time
from collections import OrderedDict
from collections.abc import Awaitable, Callable
from typing import Any, Protocol


class AsyncCache[V](Protocol):
    async def get_or_load(self, key: str, loader: Callable[[], Awaitable[V]]) -> V: ...


class TTLCache[V]:
    def __init__(
        self, ttl_seconds: float, max_entries: int = 10_000, clock: Callable[[], float] = time.monotonic
    ) -> None:
        self._ttl = ttl_seconds
        self._max = max_entries
        self._clock = clock
        self._data: OrderedDict[str, tuple[float, V]] = OrderedDict()
        self._inflight: dict[str, asyncio.Future[V]] = {}

    def __len__(self) -> int:
        return len(self._data)

    def get(self, key: str) -> V | None:
        found, value = self._lookup(key)
        return value if found else None

    def _lookup(self, key: str) -> tuple[bool, V | None]:
        """(чи є живий запис, значення). Окремо від get(), бо None теж можна кешувати («картки немає»)."""
        item = self._data.get(key)
        if item is None:
            return False, None
        expires, value = item
        if self._clock() >= expires:
            del self._data[key]
            return False, None
        self._data.move_to_end(key)
        return True, value

    def set(self, key: str, value: V, ttl_seconds: float | None = None) -> None:
        """`ttl_seconds` — інший строк для цього запису (напр. коротший для застарілої відповіді)."""
        self._data[key] = (self._clock() + (self._ttl if ttl_seconds is None else ttl_seconds), value)
        self._data.move_to_end(key)
        while len(self._data) > self._max:
            self._data.popitem(last=False)

    async def get_or_load(self, key: str, loader: Callable[[], Awaitable[V]]) -> V:
        found, cached = self._lookup(key)
        if found:
            return cached  # type: ignore[return-value]
        if key in self._inflight:
            return await asyncio.shield(self._inflight[key])

        future: asyncio.Future[V] = asyncio.get_running_loop().create_future()
        self._inflight[key] = future
        try:
            value = await loader()
        except BaseException as e:
            future.set_exception(e)
            future.exception()  # позначаємо як прочитану, щоб не було попередження, якщо ніхто не чекав
            raise
        else:
            self.set(key, value)
            future.set_result(value)
            return value
        finally:
            del self._inflight[key]


class Cache[V](AsyncCache[V], Protocol):
    """Кеш, яким користуються сервіси: TTLCache (лише пам'ять) або TieredCache (пам'ять + Postgres)."""

    def get(self, key: str) -> V | None: ...

    def set(self, key: str, value: V) -> None: ...


class CacheFactory(Protocol):
    """Створює кеш за назвою. `value_type` потрібен постійному кешу, щоб зберегти значення в JSON і прочитати назад."""

    def __call__(self, name: str, value_type: Any, ttl_seconds: float, max_entries: int) -> Cache[Any]: ...


def memory_caches(name: str, value_type: Any, ttl_seconds: float, max_entries: int) -> Cache[Any]:  # noqa: ARG001
    """Типова фабрика: кеш лише в пам'яті процесу (тести, локальний запуск без БД-кешу)."""
    return TTLCache(ttl_seconds, max_entries)
