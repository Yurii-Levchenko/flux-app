import asyncio

import pytest

from app.core.cache import TTLCache


class Clock:
    def __init__(self) -> None:
        self.now = 0.0

    def __call__(self) -> float:
        return self.now


def test_get_set_and_expiry() -> None:
    clock = Clock()
    cache: TTLCache[str] = TTLCache(ttl_seconds=10, clock=clock)
    cache.set("a", "1")
    assert cache.get("a") == "1"
    clock.now = 9.9
    assert cache.get("a") == "1"
    clock.now = 10
    assert cache.get("a") is None
    assert len(cache) == 0


def test_lru_eviction_keeps_recently_used() -> None:
    cache: TTLCache[int] = TTLCache(ttl_seconds=100, max_entries=2)
    cache.set("a", 1)
    cache.set("b", 2)
    assert cache.get("a") == 1  # 'a' став найсвіжішим
    cache.set("c", 3)  # витісняє 'b'
    assert cache.get("b") is None
    assert cache.get("a") == 1
    assert cache.get("c") == 3


@pytest.mark.anyio
async def test_get_or_load_caches() -> None:
    cache: TTLCache[str] = TTLCache(ttl_seconds=100)
    calls = 0

    async def loader() -> str:
        nonlocal calls
        calls += 1
        return "v"

    assert await cache.get_or_load("k", loader) == "v"
    assert await cache.get_or_load("k", loader) == "v"
    assert calls == 1


@pytest.mark.anyio
async def test_concurrent_requests_share_one_load() -> None:
    cache: TTLCache[str] = TTLCache(ttl_seconds=100)
    calls = 0
    release = asyncio.Event()

    async def loader() -> str:
        nonlocal calls
        calls += 1
        await release.wait()
        return "v"

    tasks = [asyncio.create_task(cache.get_or_load("k", loader)) for _ in range(20)]
    await asyncio.sleep(0)
    release.set()
    assert await asyncio.gather(*tasks) == ["v"] * 20
    assert calls == 1


@pytest.mark.anyio
async def test_failed_load_is_not_cached_and_propagates_to_waiters() -> None:
    cache: TTLCache[str] = TTLCache(ttl_seconds=100)
    release = asyncio.Event()

    async def failing() -> str:
        await release.wait()
        raise RuntimeError("down")

    tasks = [asyncio.create_task(cache.get_or_load("k", failing)) for _ in range(3)]
    await asyncio.sleep(0)
    release.set()
    results = await asyncio.gather(*tasks, return_exceptions=True)
    assert all(isinstance(r, RuntimeError) for r in results)

    async def ok() -> str:
        return "v"

    assert await cache.get_or_load("k", ok) == "v"
