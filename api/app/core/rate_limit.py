"""Обмеження частоти запитів (ковзне вікно) — захист бюджету Claude і сервера від флуду.

Пам'ять процесу: для одного інстансу достатньо. Для кількох — реалізація того самого протоколу на Redis.
"""

import time
from collections import OrderedDict, deque
from collections.abc import Callable
from typing import Protocol


class RateLimiter(Protocol):
    def hit(self, key: str) -> float | None:
        """None — дозволено; інакше скільки секунд почекати."""
        ...


class SlidingWindowLimiter:
    def __init__(
        self,
        limit: int,
        window_seconds: float = 60.0,
        max_keys: int = 100_000,
        clock: Callable[[], float] = time.monotonic,
    ) -> None:
        self._limit = limit
        self._window = window_seconds
        self._max_keys = max_keys
        self._clock = clock
        self._hits: OrderedDict[str, deque[float]] = OrderedDict()

    def hit(self, key: str) -> float | None:
        if self._limit <= 0:
            return None
        now = self._clock()
        hits = self._hits.get(key)
        if hits is None:
            hits = deque()
            self._hits[key] = hits
        self._hits.move_to_end(key)
        while hits and now - hits[0] >= self._window:
            hits.popleft()
        if len(hits) >= self._limit:
            return round(self._window - (now - hits[0]), 1)
        hits.append(now)
        while len(self._hits) > self._max_keys:  # пам'ять обмежена навіть під атакою з багатьох ключів
            self._hits.popitem(last=False)
        return None
