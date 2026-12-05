import time
from datetime import UTC, datetime, timedelta

import pytest

from app.core.errors import UpstreamError
from app.core.tiered_cache import STALE_RETRY_SECONDS, PersistentCaches, TieredCache
from app.schemas import PriceResponse

pytestmark = pytest.mark.anyio
T0 = datetime(2026, 12, 6, 12, tzinfo=UTC)


class FakeStore:
    def __init__(self) -> None:
        self.rows: dict[tuple[str, str], tuple[str, datetime]] = {}
        self.loads = 0

    async def load(self, namespace: str, key: str) -> tuple[str, datetime] | None:
        self.loads += 1
        return self.rows.get((namespace, key))

    async def save(self, namespace: str, key: str, value: str, fetched_at: datetime) -> None:
        self.rows[(namespace, key)] = (value, fetched_at)

    def save_later(self, namespace: str, key: str, value: str, fetched_at: datetime) -> None:
        self.rows[(namespace, key)] = (value, fetched_at)


class Clock:
    def __init__(self) -> None:
        self.now = T0

    def __call__(self) -> datetime:
        return self.now


def cache(store: FakeStore, clock: Clock, value_type: object = PriceResponse | None) -> TieredCache[object]:
    return TieredCache(store, "prices", value_type, 3600, 100, now=clock)


class Loader:
    def __init__(self, value: object = None, error: Exception | None = None) -> None:
        self.value, self.error, self.calls = value, error, 0

    async def __call__(self) -> object:
        self.calls += 1
        if self.error:
            raise self.error
        return self.value


PRICE = PriceResponse(card_id="sv3-125", name="Charizard ex", raw=[])


async def test_survives_restart_through_store() -> None:
    store, clock = FakeStore(), Clock()
    load = Loader(PRICE)
    assert await cache(store, clock).get_or_load("sv3-125", load) == PRICE
    # Новий процес (порожня пам'ять): значення з БД, джерело не чіпаємо.
    again = Loader(PRICE)
    assert await cache(store, clock).get_or_load("sv3-125", again) == PRICE
    assert (load.calls, again.calls) == (1, 0)


async def test_memory_hit_skips_store() -> None:
    store, clock = FakeStore(), Clock()
    c = cache(store, clock)
    await c.get_or_load("k", Loader(PRICE))
    await c.get_or_load("k", Loader(PRICE))
    assert store.loads == 1


async def test_stale_entry_is_refreshed() -> None:
    store, clock = FakeStore(), Clock()
    await cache(store, clock).get_or_load("k", Loader(PRICE))
    clock.now = T0 + timedelta(hours=2)
    fresh = PRICE.model_copy(update={"name": "Charizard ex (new)"})
    load = Loader(fresh)
    assert await cache(store, clock).get_or_load("k", load) == fresh
    assert load.calls == 1
    assert store.rows[("prices", "k")][1] == clock.now


async def test_source_down_serves_stale_briefly() -> None:
    store, clock = FakeStore(), Clock()
    await cache(store, clock).get_or_load("k", Loader(PRICE))
    clock.now = T0 + timedelta(days=3)
    c = cache(store, clock)
    assert await c.get_or_load("k", Loader(error=UpstreamError("down"))) == PRICE
    # Застаріле тримаємо в пам'яті лише кілька хвилин — потім знову пробуємо джерело.
    assert c._memory._data["k"][0] <= time.monotonic() + STALE_RETRY_SECONDS


async def test_source_down_without_stored_value_raises() -> None:
    with pytest.raises(UpstreamError):
        await cache(FakeStore(), Clock()).get_or_load("k", Loader(error=UpstreamError("down")))


async def test_none_is_cached_too() -> None:
    store, clock = FakeStore(), Clock()
    await cache(store, clock).get_or_load("missing", Loader(None))
    load = Loader(PRICE)
    assert await cache(store, clock).get_or_load("missing", load) is None
    assert load.calls == 0


async def test_unreadable_value_is_ignored() -> None:
    store, clock = FakeStore(), Clock()
    store.rows[("prices", "k")] = ('{"broken": true}', T0)
    load = Loader(PRICE)
    assert await cache(store, clock).get_or_load("k", load) == PRICE
    assert load.calls == 1


async def test_set_persists_and_get_reads_memory() -> None:
    store, clock = FakeStore(), Clock()
    c = cache(store, clock)
    c.set("k", PRICE)
    assert c.get("k") == PRICE
    assert ("prices", "k") in store.rows


async def test_factory_uses_namespaces() -> None:
    store = FakeStore()
    caches = PersistentCaches(store)
    caches("a", dict, 60, 10).set("k", {"x": 1})
    caches("b", dict, 60, 10).set("k", {"x": 2})
    assert set(store.rows) == {("a", "k"), ("b", "k")}
