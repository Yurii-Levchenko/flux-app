"""Клієнт Scryfall (зображення карток і іконки сетів Magic): https://scryfall.com/docs/api.

Правила (https://scryfall.com/docs/api, /docs/api/rate-limits, перевірено 03.12.2026):
- кожен запит з власним User-Agent і заголовком Accept;
- /cards/collection — до 2 запитів на секунду (пауза 500 мс), решта — до 10 на секунду; 429 не ігнорувати;
- дані кешувати щонайменше на 24 години; файли зображень (*.scryfall.io) лімітів не мають;
- дані й зображення не можна ставити за пейвол; зображення не обрізати й не змінювати, підпис художника не прибирати.
"""

import asyncio
import time
from collections.abc import Awaitable, Callable
from typing import Any

import httpx

from app.core.errors import UpstreamError

SOURCE = "Scryfall"
USER_AGENT = "FluxApp/0.7 (+https://github.com/Yurii-Levchenko/flux-app)"
HEADERS = {"User-Agent": USER_AGENT, "Accept": "application/json"}
COLLECTION_MAX = 75  # ідентифікаторів за один запит /cards/collection
MIN_GAP_SECONDS = 0.5  # найсуворіший ліміт серед методів, якими користуємось (2 на секунду)

SfItem = dict[str, Any]


class ScryfallClient:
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

    async def sets(self) -> list[SfItem]:
        return await self._request("GET", "/sets")

    async def collection(self, identifiers: list[dict[str, str]]) -> list[SfItem]:
        """Картки за ідентифікаторами ({"set", "collector_number"} або {"id"}); не знайдені просто відсутні."""
        found: list[SfItem] = []
        for i in range(0, len(identifiers), COLLECTION_MAX):
            found += await self._request(
                "POST", "/cards/collection", {"identifiers": identifiers[i : i + COLLECTION_MAX]}
            )
        return found

    async def _request(self, method: str, path: str, body: dict[str, Any] | None = None) -> list[SfItem]:
        async with self._lock:  # запити по черзі, з паузою між ними
            wait = self._last + self._gap - self._clock()
            if wait > 0:
                await self._sleep(wait)
            try:
                resp = await self._http.request(method, f"{self._base_url}{path}", json=body, headers=HEADERS)
            except httpx.HTTPError as e:
                raise UpstreamError(f"{SOURCE} недоступний") from e
            finally:
                self._last = self._clock()
        if resp.status_code == httpx.codes.TOO_MANY_REQUESTS:
            raise UpstreamError(f"{SOURCE}: перевищено ліміт запитів")
        if resp.is_error:
            raise UpstreamError(f"{SOURCE} відповів помилкою ({resp.status_code})")
        data = resp.json().get("data") if isinstance(resp.json(), dict) else None
        return [i for i in data if isinstance(i, dict)] if isinstance(data, list) else []
