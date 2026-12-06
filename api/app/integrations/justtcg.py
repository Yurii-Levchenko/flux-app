"""Клієнт JustTCG (каталог і ціни raw за станом картки для One Piece, Magic, Yu-Gi-Oh!, Lorcana): https://justtcg.com.

Лише транспорт: HTTP-запит з ключем, перетворення мережевих помилок і помилок API на UpstreamError.
Кешування й розбір відповіді — у сервісі (`services/tcg_catalogs.py`).

Безкоштовний ключ (https://justtcg.com/pricing, 03.12.2026): 1 000 запитів на місяць, 100 на добу, 10 на хвилину,
до 20 карток за запит. Ціни разом з картками: окремого запиту за ціною немає.
"""

from typing import Any

import httpx

from app.core.errors import UpstreamError

JtItem = dict[str, Any]
SOURCE = "JustTCG"


class JustTcgClient:
    def __init__(self, http: httpx.AsyncClient, api_key: str, base_url: str) -> None:
        self._http = http
        self._api_key = api_key
        self._base_url = base_url.rstrip("/")

    async def sets(self, game: str) -> list[JtItem]:
        data, _ = await self._get("/sets", {"game": game})
        return data

    async def cards(self, game: str, set_id: str, offset: int, limit: int) -> tuple[list[JtItem], bool]:
        """Сторінка карток сету з цінами; (картки, чи є ще)."""
        params = {"game": game, "set": set_id, "offset": str(offset), "limit": str(limit)}
        return await self._get("/cards", params)

    async def search(self, game: str, query: str, number: str | None, limit: int) -> list[JtItem]:
        """Пошук карток гри за назвою (`q`) і, якщо є, номером — для скану. Ціни приходять разом з картками."""
        params = {"game": game, "q": query, "limit": str(limit)}
        if number:
            params["number"] = number
        data, _ = await self._get("/cards", params)
        return data

    async def card(self, card_id: str) -> JtItem | None:
        """Картка за ID JustTCG (UUID або текстовий ID). None — не знайдено."""
        data, _ = await self._get("/cards", {"cardId": card_id})
        return data[0] if data else None

    async def _get(self, path: str, params: dict[str, str]) -> tuple[list[JtItem], bool]:
        try:
            # Абсолютна адреса: спільний клієнт має base_url TCGdex.
            resp = await self._http.get(f"{self._base_url}{path}", params=params, headers={"x-api-key": self._api_key})
        except httpx.HTTPError as e:
            raise UpstreamError(f"{SOURCE} недоступний, спробуй пізніше") from e
        if resp.status_code in (httpx.codes.UNAUTHORIZED, httpx.codes.FORBIDDEN):
            raise UpstreamError(f"{SOURCE} відхилив ключ доступу")
        if resp.status_code == httpx.codes.TOO_MANY_REQUESTS:
            raise UpstreamError(f"Вичерпано ліміт запитів до {SOURCE}, спробуй завтра")
        if resp.status_code == httpx.codes.NOT_FOUND:
            return [], False
        if resp.is_error:
            raise UpstreamError(f"{SOURCE} відповів помилкою ({resp.status_code})")
        body = resp.json()
        if not isinstance(body, dict):
            return [], False
        data = body.get("data")
        meta = body.get("meta") or {}
        items = [i for i in data if isinstance(i, dict)] if isinstance(data, list) else []
        return items, bool(meta.get("hasMore")) if isinstance(meta, dict) else False
