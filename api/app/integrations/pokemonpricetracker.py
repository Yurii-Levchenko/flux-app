"""Клієнт PokemonPriceTracker (ціни Pokémon, зокрема грейдованих карток за продажами eBay): https://www.pokemonpricetracker.com.

Лише транспорт: HTTP-запит з ключем, перетворення мережевих помилок і помилок API на UpstreamError.
Кешування й вибір цін — у сервісі (`services/graded_prices.py`).

Ліміти безкоштовного ключа (заголовки відповіді, 03.12.2026): 100 кредитів на добу, 60 запитів на хвилину.
Картка з `includeEbay=true` коштує 2 кредити (1 — картка, 1 — дані eBay), навіть якщо нічого не знайдено.
"""

from typing import Any

import httpx

from app.core.errors import UpstreamError

PptCard = dict[str, Any]


class PokemonPriceTrackerClient:
    def __init__(self, http: httpx.AsyncClient, api_key: str, base_url: str) -> None:
        self._http = http
        self._api_key = api_key
        self._base_url = base_url.rstrip("/")

    async def search_cards(self, name: str, set_name: str, limit: int = 1) -> list[PptCard]:
        """Картки з даними продажів за грейдами (`ebay.salesByGrade`). Кожна картка у відповіді — 2 кредити."""
        params = {"search": name, "set": set_name, "limit": str(limit), "includeEbay": "true"}
        try:
            # Абсолютна адреса: спільний клієнт має base_url TCGdex, а пул з'єднань — один на застосунок.
            resp = await self._http.get(
                f"{self._base_url}/cards",
                params=params,
                headers={"Authorization": f"Bearer {self._api_key}"},
            )
        except httpx.HTTPError as e:
            raise UpstreamError("Джерело цін грейдованих карток недоступне") from e
        if resp.status_code in (httpx.codes.UNAUTHORIZED, httpx.codes.FORBIDDEN):
            raise UpstreamError("Джерело цін грейдованих карток відхилило ключ доступу")
        if resp.status_code == httpx.codes.TOO_MANY_REQUESTS:
            raise UpstreamError("Вичерпано ліміт запитів до джерела цін грейдованих карток")
        if resp.is_error:
            raise UpstreamError(f"Джерело цін грейдованих карток відповіло помилкою ({resp.status_code})")
        body = resp.json()
        data = body.get("data") if isinstance(body, dict) else None
        return [c for c in data if isinstance(c, dict)] if isinstance(data, list) else []
