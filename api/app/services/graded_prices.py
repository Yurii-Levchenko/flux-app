"""Ціни PSA 9 / PSA 10 з PokemonPriceTracker (оцінка за проданими лотами eBay і Fanatics). ADR-0013.

Кредитів мало (безкоштовний ключ — 100 на добу, картка — 2), а дані оновлюються раз на добу,
тому відповідь кешуємо за card_id на добу, включно з «цін немає».
"""

from typing import Any

from app.core.cache import AsyncCache
from app.integrations.pokemonpricetracker import PokemonPriceTrackerClient, PptCard
from app.services.ports import GradedPrices

PPT_SOURCE = "PokemonPriceTracker"
# Наші ключі → ключі в `ebay.salesByGrade`.
GRADES = {"PSA 9": "psa9", "PSA 10": "psa10"}


class PokemonPriceTrackerGradedProvider:
    def __init__(self, client: PokemonPriceTrackerClient, cache: AsyncCache[GradedPrices | None]) -> None:
        self._client = client
        self._cache = cache

    async def get_graded(self, card_id: str, name: str, set_name: str | None) -> GradedPrices | None:
        if not set_name:  # без сету пошук неоднозначний, а кожна картка у відповіді коштує кредити
            return None
        return await self._cache.get_or_load(card_id, lambda: self._load(card_id, name, set_name))

    async def _load(self, card_id: str, name: str, set_name: str) -> GradedPrices | None:
        cards = await self._client.search_cards(name, set_name, limit=1)
        card = match_card(cards, card_id, name)
        return parse_graded(card) if card else None


def match_card(cards: list[PptCard], card_id: str, name: str) -> PptCard | None:
    """Та сама картка, що в TCGdex. `externalCatalogId` у PokemonPriceTracker = ID TCGdex (напр. base1-4)."""
    for card in cards:
        external = card.get("externalCatalogId")
        if external == card_id or (external is None and str(card.get("name", "")).lower() == name.lower()):
            return card
    return None


def parse_graded(card: PptCard) -> GradedPrices | None:
    ebay = card.get("ebay") or {}
    by_grade: dict[str, Any] = ebay.get("salesByGrade") or {}
    prices: dict[str, float] = {}
    low: list[str] = []
    for label, key in GRADES.items():
        stats = by_grade.get(key)
        if not isinstance(stats, dict):
            continue
        price = grade_price(stats)
        if price is None:
            continue
        prices[label] = price
        if (stats.get("smartMarketPrice") or {}).get("confidence") == "low":
            low.append(label)
    if not prices:
        return None
    return GradedPrices(prices=prices, source=PPT_SOURCE, updated=ebay.get("updatedAt"), low_confidence=tuple(low))


def grade_price(stats: dict[str, Any]) -> float | None:
    """Зважена ринкова ціна PokemonPriceTracker; якщо її немає — медіана за 7 днів, потім загальна медіана."""
    smart = (stats.get("smartMarketPrice") or {}).get("price")
    for value in (smart, stats.get("marketPriceMedian7Day"), stats.get("medianPrice")):
        if isinstance(value, int | float) and value > 0:
            return round(float(value), 2)
    return None
