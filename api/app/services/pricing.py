"""Ціни картки. Pokémon: raw — TCGdex (TCGplayer USD і Cardmarket EUR), PSA 9 / PSA 10 — окремий провайдер (ADR-0013).
Інші категорії — каталог категорії (JustTCG, CardSight AI; ADR-0014)."""

import logging
from collections.abc import Mapping
from typing import Any

from app.core.errors import AppError, NotFoundError
from app.integrations.tcgdex import Card, TcgdexClient
from app.schemas import PricePoint, PriceResponse, TcgCategory
from app.services.ports import GradedPriceProvider, GradedPrices, PriceProvider, SetCatalog
from app.services.sets import require_catalog

log = logging.getLogger("flux.pricing")

TCGPLAYER = "TCGplayer (via TCGdex)"
CARDMARKET = "Cardmarket (via TCGdex)"
NO_PRICES_NOTE = "Для цієї картки немає ринкових цін у TCGdex."
GRADED_NOT_CONFIGURED_NOTE = "Ціни PSA 9/10 зараз недоступні: джерело цін грейдованих карток не налаштоване."
GRADED_UNAVAILABLE_NOTE = "Ціни PSA 9/10 тимчасово недоступні: джерело не відповіло. Спробуй пізніше."
GRADED_NOT_FOUND_NOTE = "Для цієї картки немає цін PSA 9/10: замало продажів з грейдом."


class TcgdexPriceProvider:
    def __init__(self, tcgdex: TcgdexClient) -> None:
        self._tcgdex = tcgdex

    async def get_price(self, card_id: str) -> PriceResponse:
        card = await self._tcgdex.get_card(card_id)
        if card is None:
            raise NotFoundError(f"Картку {card_id} не знайдено")
        return parse_price(card_id, card)


def parse_price(card_id: str, card: Card) -> PriceResponse:
    pricing = card.get("pricing") or {}
    raw = tcgplayer_points(pricing.get("tcgplayer") or {})
    if pricing.get("cardmarket"):
        raw.append(cardmarket_point(pricing["cardmarket"]))
    notes = [] if raw else [NO_PRICES_NOTE]
    return PriceResponse(
        card_id=card_id,
        name=card.get("name", card_id),
        number=card.get("localId"),
        set_name=(card.get("set") or {}).get("name"),
        image=card_image(card),
        raw=raw,
        graded=None,
        notes=notes,
    )


def card_image(card: Card) -> str | None:
    return f"{card['image']}/high.webp" if card.get("image") else None


def tcgplayer_points(tcg: dict[str, Any]) -> list[PricePoint]:
    """У блоці TCGplayer варіанти (holofoil, normal…) — це словники; 'unit' і 'updated' — метадані."""
    return [
        PricePoint(
            source=TCGPLAYER,
            currency=tcg.get("unit", "USD"),
            low=p.get("lowPrice"),
            market=p.get("marketPrice") or p.get("midPrice"),
            high=p.get("highPrice"),
            updated=tcg.get("updated"),
            variant=variant,
        )
        for variant, p in tcg.items()
        if isinstance(p, dict)
    ]


def cardmarket_point(cm: dict[str, Any]) -> PricePoint:
    return PricePoint(
        source=CARDMARKET,
        currency=cm.get("unit", "EUR"),
        low=cm.get("low"),
        market=cm.get("trend") or cm.get("avg30"),
        high=None,
        updated=cm.get("updated"),
        variant="normal",
    )


class CardPriceService:
    """GET /price і /grade-advice: raw + PSA 9 / PSA 10.

    Портфель і соціальні функції беруть лише raw (`PriceProvider`), щоб не витрачати кредити джерела graded-цін.
    Graded — необов'язкова частина: без ключа або коли джерело впало, `graded = None` і пояснення в `notes`.
    """

    def __init__(
        self,
        prices: PriceProvider,
        graded: GradedPriceProvider | None,
        catalogs: Mapping[TcgCategory, SetCatalog] | None = None,
    ) -> None:
        self._prices = prices
        self._graded = graded
        self._catalogs = catalogs or {}

    async def get_price(self, card_id: str, category: TcgCategory = "pokemon") -> PriceResponse:
        if category != "pokemon":
            # Інші ігри й спорт: raw (і PSA для спорту) дає сам каталог категорії.
            return await require_catalog(self._catalogs, category).get_price(card_id)
        price = await self._prices.get_price(card_id)
        graded, notes = await self._graded_for(price)
        return price.model_copy(
            update={
                "graded": graded.prices if graded else None,
                "graded_source": graded.source if graded else None,
                "notes": price.notes + notes,
            }
        )

    async def _graded_for(self, price: PriceResponse) -> tuple[GradedPrices | None, list[str]]:
        if self._graded is None:
            return None, [GRADED_NOT_CONFIGURED_NOTE]
        try:
            graded = await self._graded.get_graded(price.card_id, price.name, price.set_name)
        except AppError as e:
            log.warning("graded prices unavailable for %s: %s", price.card_id, e.message)
            return None, [GRADED_UNAVAILABLE_NOTE]
        if graded is None:
            return None, [GRADED_NOT_FOUND_NOTE]
        return graded, graded_notes(graded)


def graded_notes(graded: GradedPrices) -> list[str]:
    grades = " / ".join(graded.prices)
    updated = f", оновлено {graded.updated[:10]}" if graded.updated else ""
    notes = [
        f"{grades}: оцінка {graded.source} за проданими лотами eBay (і Fanatics), USD{updated}. "
        "Це не гарантована ціна продажу."
    ]
    if graded.low_confidence:
        notes.append(f"Оцінка {', '.join(graded.low_confidence)} спирається на мало продажів — може бути неточною.")
    return notes
