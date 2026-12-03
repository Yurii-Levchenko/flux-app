"""Клієнт optcgapi.com (зображення карток One Piece): https://optcgapi.com/documentation.

Умови (https://optcgapi.com/documentation, https://optcgapi.com/about/general, перевірено 03.12.2026): лише GET,
без ключа; автор просить не робити надмірної кількості запитів (сервер він оплачує сам) і попереджає про денні
ліміти. Окремої сторінки з умовами чи ліцензією немає; торгові марки — Eiichiro Oda, Bandai, Shonen Jump, Viz Media.
Тому: один запит на сет, кеш 24 години, пауза між запитами, /api/allSetCards/ (2,4 МБ) не використовуємо.
"""

import asyncio
import time
from collections.abc import Awaitable, Callable
from typing import Any

import httpx

from app.core.errors import UpstreamError

SOURCE = "optcgapi.com"
HEADERS = {"User-Agent": "FluxApp/0.7 (+https://github.com/Yurii-Levchenko/flux-app)", "Accept": "application/json"}
MIN_GAP_SECONDS = 1.0

OpItem = dict[str, Any]


class OptcgClient:
    def __init__(
        self,
        http: httpx.AsyncClient,
        base_url: str,
        *,
        min_gap: float = MIN_GAP_SECONDS,
        clock: Callable[[], float] = time.monotonic,
        sleep: Callable[[float], Awaitable[None]] = asyncio.sleep,
    ) -> None:
        self._http = http
        self._base_url = base_url.rstrip("/")
        self._gap = min_gap
        self._clock = clock
        self._sleep = sleep
        self._lock = asyncio.Lock()
        self._last = -min_gap

    async def all_sets(self) -> list[OpItem]:
        """Бустери: [{"set_id": "OP-01", "set_name": "Romance Dawn"}, …]."""
        return await self._get("/api/allSets/")

    async def set_cards(self, set_id: str) -> list[OpItem]:
        """Картки бустера (OP-17, OP14-EB04) або стартової колоди (ST-01); [] — немає в базі."""
        kind = "decks" if set_id.startswith("ST") else "sets"
        return await self._get(f"/api/{kind}/{set_id}/")

    async def _get(self, path: str) -> list[OpItem]:
        async with self._lock:
            wait = self._last + self._gap - self._clock()
            if wait > 0:
                await self._sleep(wait)
            try:
                resp = await self._http.get(f"{self._base_url}{path}", headers=HEADERS)
            except httpx.HTTPError as e:
                raise UpstreamError(f"{SOURCE} недоступний") from e
            finally:
                self._last = self._clock()
        if resp.status_code == httpx.codes.NOT_FOUND:
            return []
        if resp.is_error:
            raise UpstreamError(f"{SOURCE} відповів помилкою ({resp.status_code})")
        body = resp.json()
        return [i for i in body if isinstance(i, dict)] if isinstance(body, list) else []
