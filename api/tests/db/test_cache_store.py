from datetime import UTC, datetime

import pytest
from sqlalchemy.ext.asyncio import AsyncEngine, async_sessionmaker

from app.repositories.cache import DbCacheStore

pytestmark = pytest.mark.anyio
T0 = datetime(2026, 12, 6, 12, tzinfo=UTC)


async def test_save_load_and_overwrite(db_engine: AsyncEngine) -> None:
    store = DbCacheStore(async_sessionmaker(db_engine, expire_on_commit=False))
    assert await store.load("tcgdex:en", "sv3-125") is None
    await store.save("tcgdex:en", "sv3-125", '{"a":1}', T0)
    assert await store.load("tcgdex:en", "sv3-125") == ('{"a":1}', T0)
    later = datetime(2026, 12, 7, tzinfo=UTC)
    store.save_later("tcgdex:en", "sv3-125", '{"a":2}', later)
    await store.drain()
    assert await store.load("tcgdex:en", "sv3-125") == ('{"a":2}', later)
    assert await store.load("tcgdex:ja", "sv3-125") is None


async def test_db_errors_do_not_break_requests() -> None:
    def broken() -> object:
        raise RuntimeError("db down")

    store = DbCacheStore(broken)  # type: ignore[arg-type]
    assert await store.load("ns", "k") is None
    await store.save("ns", "k", "{}", T0)  # без винятку
