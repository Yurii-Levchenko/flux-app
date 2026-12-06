"""Клієнт CardSight AI (каталог спортивних карток і ціни за завершеними продажами eBay): https://cardsight.ai.

Лише транспорт. Документація: https://api.cardsight.ai/documentation.
Безкоштовний ключ (https://cardsight.ai/pricing, 03.12.2026): 750 запитів на місяць, 4 на секунду;
зображення карток у ліміт не рахуються. Умови (https://cardsight.ai/terms, §3(c)): дані й зображення можна
кешувати лише короткостроково, щоб застосунок працював швидше, і не можна збирати з них власну базу.
"""

from typing import Any

import httpx

from app.core.errors import UpstreamError

CsItem = dict[str, Any]
SOURCE = "CardSight AI"


class CardSightClient:
    def __init__(self, http: httpx.AsyncClient, api_key: str, base_url: str) -> None:
        self._http = http
        self._api_key = api_key
        self._base_url = base_url.rstrip("/")

    async def releases(self, segment: str, min_year: int, take: int) -> list[CsItem]:
        """Релізи (продуктові лінійки: 2023 Panini Prizm…) одного виду спорту, новіші першими."""
        params = {"segment": segment, "min_year": str(min_year), "sort": "year", "order": "desc", "take": str(take)}
        body = await self._json("/v1/catalog/releases", params)
        return _items(body, "releases")

    async def release_cards(self, release_id: str, skip: int, take: int) -> tuple[list[CsItem], int]:
        """Картки релізу за номером; (картки, всього)."""
        params = {"skip": str(skip), "take": str(take), "sort": "number"}
        body = await self._json(f"/v1/catalog/releases/{release_id}/cards", params)
        total = body.get("total_count") if isinstance(body, dict) else None
        return _items(body, "cards"), total if isinstance(total, int) else 0

    async def search_cards(
        self, name: str, number: str | None, take: int, *, release: str | None = None
    ) -> list[CsItem]:
        """Пошук по всьому каталогу для скану: ім'я гравця (частковий збіг), точний номер, лінійка (releaseName,
        частковий збіг). Новіші релізи першими: без sort порядок довільний."""
        params = {"name": name, "take": str(take), "sort": "year", "order": "desc"}
        if number:
            params["number"] = number
        if release:
            params["releaseName"] = release
        return _items(await self._json("/v1/catalog/cards", params), "cards")

    async def pricing(self, card_id: str, period: str) -> CsItem | None:
        """Продажі картки: raw і за грейдами. None — картки немає."""
        body = await self._json(f"/v1/pricing/{card_id}", {"period": period, "limit": "100"}, allow_404=True)
        if not isinstance(body, dict):
            return None
        data = body.get("data", body)
        return data if isinstance(data, dict) and data.get("card") else None

    async def image(self, card_id: str) -> bytes | None:
        """JPEG картки. None — зображення немає."""
        resp = await self._request(f"/v1/images/cards/{card_id}", {"format": "raw"}, allow_404=True)
        return resp.content if resp is not None else None

    async def _json(self, path: str, params: dict[str, str], *, allow_404: bool = False) -> Any:
        resp = await self._request(path, params, allow_404=allow_404)
        return resp.json() if resp is not None else None

    async def _request(self, path: str, params: dict[str, str], *, allow_404: bool) -> httpx.Response | None:
        try:
            resp = await self._http.get(f"{self._base_url}{path}", params=params, headers={"X-API-Key": self._api_key})
        except httpx.HTTPError as e:
            raise UpstreamError(f"{SOURCE} недоступний, спробуй пізніше") from e
        if resp.status_code in (httpx.codes.UNAUTHORIZED, httpx.codes.FORBIDDEN):
            raise UpstreamError(f"{SOURCE} відхилив ключ доступу")
        if resp.status_code == httpx.codes.TOO_MANY_REQUESTS:
            raise UpstreamError(f"Вичерпано ліміт запитів до {SOURCE}, спробуй пізніше")
        if resp.status_code in (httpx.codes.NOT_FOUND, httpx.codes.BAD_REQUEST) and allow_404:
            return None  # 400 — невалідний UUID: для нас це теж «картки немає»
        if resp.is_error:
            raise UpstreamError(f"{SOURCE} відповів помилкою ({resp.status_code})")
        return resp


def _items(body: Any, key: str) -> list[CsItem]:
    data = body.get(key) if isinstance(body, dict) else None
    return [i for i in data if isinstance(i, dict)] if isinstance(data, list) else []
