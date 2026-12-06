"""Клієнт TCGdex (каталог і ціни Pokémon TCG): https://tcgdex.dev. Безкоштовний, без ключа.

Лише транспорт: HTTP-запити, кеш карток, перетворення мережевих помилок на UpstreamError.
Що робити з даними, вирішують сервіси.
"""

import asyncio
import logging
from collections.abc import Sequence
from typing import Any

import httpx

from app.core.cache import AsyncCache
from app.core.errors import UpstreamError

Card = dict[str, Any]

# TCGdex інколи на мить віддає 503 (перезапуск, перевантаження): повторюємо, перш ніж показати помилку.
# Обриви з'єднання повторює сам транспорт (http_retries), а статуси 5xx — лише тут.
RETRY_STATUSES = frozenset({429, 500, 502, 503, 504})
RETRY_DELAYS = (0.3, 1.0)

log = logging.getLogger(__name__)


class TcgdexClient:
    def __init__(
        self,
        http: httpx.AsyncClient,
        cache: AsyncCache[Card | None],
        base_url: str = "",
        retry_delays: Sequence[float] = RETRY_DELAYS,
    ) -> None:
        """`base_url` — інша мова каталогу (напр. .../v2/ja); порожній — base_url самого http-клієнта."""
        self._http = http
        self._cache = cache
        self._base = base_url.rstrip("/")
        self._retry_delays = tuple(retry_delays)

    async def get_card(self, card_id: str) -> Card | None:
        """Повна картка з цінами; None — такої картки немає. Кешується (і відсутність теж)."""
        return await self._cache.get_or_load(card_id, lambda: self._fetch_card(card_id))

    async def search(self, name: str, local_id: str | None = None, hp: int | None = None) -> list[Card]:
        params = {"name": name}
        if local_id:
            params["localId"] = local_id
        if hp:
            params["hp"] = f"eq:{hp}"
        data = await self._request("/cards", params=params)
        return data if isinstance(data, list) else []

    async def find_pokemon(self, dex_id: int, illustrator: str, hp: int | None = None) -> list[Card]:
        """Картки покемона (номер у Pokédex) від цього ілюстратора — щоб знайти той самий арт в іншій мові.

        Ілюстратор без «eq:» — TCGdex тоді шукає без урахування регістру ('tetsuya koizumi')."""
        params = {"dexId": f"eq:{dex_id}", "illustrator": illustrator}
        if hp:
            params["hp"] = f"eq:{hp}"
        data = await self._request("/cards", params=params)
        return data if isinstance(data, list) else []

    async def list_sets(self) -> list[Card]:
        data = await self._request("/sets")
        return [s for s in data if isinstance(s, dict)] if isinstance(data, list) else []

    async def get_set(self, set_id: str) -> Card | None:
        """Сет зі списком карток; None — такого сету немає."""
        data = await self._request(f"/sets/{set_id}", allow_404=True)
        return data if isinstance(data, dict) else None

    async def _fetch_card(self, card_id: str) -> Card | None:
        data = await self._request(f"/cards/{card_id}", allow_404=True)
        return data if isinstance(data, dict) else None

    async def _request(self, path: str, params: dict[str, str] | None = None, *, allow_404: bool = False) -> Any:
        resp = await self._get(path, params)
        for delay in self._retry_delays:
            if resp.status_code not in RETRY_STATUSES:
                break
            log.warning("TCGdex %s → %s, повторюємо через %.1f с", path, resp.status_code, delay)
            await asyncio.sleep(delay)
            resp = await self._get(path, params)
        if resp.status_code == httpx.codes.NOT_FOUND and allow_404:
            return None
        if resp.is_error:
            raise UpstreamError(f"Каталог карток відповів помилкою ({resp.status_code})")
        return resp.json()

    async def _get(self, path: str, params: dict[str, str] | None) -> httpx.Response:
        try:
            return await self._http.get(f"{self._base}{path}", params=params)
        except httpx.HTTPError as e:
            raise UpstreamError("Каталог карток недоступний, спробуй пізніше") from e
