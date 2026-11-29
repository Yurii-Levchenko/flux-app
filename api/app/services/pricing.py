"""Ціни. Raw — TCGplayer і Cardmarket через TCGdex. Грейдовані (PSA 9/10) — джерело ще не підключене."""

import httpx

from app.cache import TTLCache
from app.core.config import settings
from app.schemas import PricePoint, PriceResponse

_cache = TTLCache(settings.price_cache_ttl_seconds)


class CardNotFound(Exception):
    pass


def _tcgplayer_points(tcg: dict) -> list[PricePoint]:
    points = []
    for variant, p in tcg.items():
        if not isinstance(p, dict):
            continue  # пропускаємо 'unit', 'updated'
        points.append(
            PricePoint(
                source="TCGplayer (via TCGdex)",
                currency=tcg.get("unit", "USD"),
                low=p.get("lowPrice"),
                market=p.get("marketPrice") or p.get("midPrice"),
                high=p.get("highPrice"),
                updated=tcg.get("updated"),
                variant=variant,
            )
        )
    return points


def _cardmarket_point(cm: dict) -> PricePoint:
    return PricePoint(
        source="Cardmarket (via TCGdex)",
        currency=cm.get("unit", "EUR"),
        low=cm.get("low"),
        market=cm.get("trend") or cm.get("avg30"),
        high=None,
        updated=cm.get("updated"),
        variant="normal",
    )


async def get_price(card_id: str) -> PriceResponse:
    cached = _cache.get(card_id)
    if cached:
        return cached

    async with httpx.AsyncClient(base_url=settings.tcgdex_base_url, timeout=10) as client:
        resp = await client.get(f"/cards/{card_id}")
    if resp.status_code == 404:
        raise CardNotFound(card_id)
    resp.raise_for_status()
    card = resp.json()

    pricing = card.get("pricing") or {}
    raw: list[PricePoint] = []
    if pricing.get("tcgplayer"):
        raw.extend(_tcgplayer_points(pricing["tcgplayer"]))
    if pricing.get("cardmarket"):
        raw.append(_cardmarket_point(pricing["cardmarket"]))

    notes = []
    if not raw:
        notes.append("Для цієї картки немає ринкових цін у TCGdex.")
    notes.append("Ціни грейдованих карток (PSA 9/10) ще не підключені — TODO: JustTCG / PokemonPriceTracker.")

    result = PriceResponse(
        card_id=card_id,
        name=card.get("name", card_id),
        set_name=(card.get("set") or {}).get("name"),
        image=f"{card['image']}/high.webp" if card.get("image") else None,
        raw=raw,
        graded=None,
        notes=notes,
    )
    _cache.set(card_id, result)
    return result
