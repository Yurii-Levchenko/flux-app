"""Клієнт TCGdex (каталог і ціни Pokémon TCG): https://tcgdex.dev. Безкоштовний, без ключа.

Лише транспорт: HTTP-запити, кеш карток, перетворення мережевих помилок на UpstreamError.
Що робити з даними, вирішують сервіси.
"""

from typing import Any

import httpx

from app.core.cache import AsyncCache
from app.core.errors import UpstreamError

Card = dict[str, Any]


class TcgdexClient:
    def __init__(self, http: httpx.AsyncClient, cache: AsyncCache[Card | None], base_url: str = "") -> None:
        """`base_url` — інша мова каталогу (напр. .../v2/ja); порожній — base_url самого http-клієнта."""
        self._http = http
        self._cache = cache
        self._base = base_url.rstrip("/")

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
        try:
            resp = await self._http.get(f"{self._base}{path}", params=params)
        except httpx.HTTPError as e:
            raise UpstreamError("Каталог карток недоступний, спробуй пізніше") from e
        if resp.status_code == httpx.codes.NOT_FOUND and allow_404:
            return None
        if resp.is_error:
            raise UpstreamError(f"Каталог карток відповів помилкою ({resp.status_code})")
        return resp.json()
