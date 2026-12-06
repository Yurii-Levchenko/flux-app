"""Ціни картки. Pokémon: raw — TCGdex (TCGplayer USD і Cardmarket EUR), PSA 9 / PSA 10 — окремий провайдер (ADR-0013).
Інші категорії — каталог категорії (JustTCG, CardSight AI; ADR-0014)."""

import logging
from collections.abc import Mapping
from typing import TYPE_CHECKING, Any

from app.core.errors import AppError, NotFoundError
from app.integrations.tcgdex import Card, TcgdexClient
from app.schemas import CardmarketTrend, PricePoint, PriceResponse, TcgCategory
from app.services.ports import GradedPriceProvider, GradedPrices, PriceProvider, SetCatalog
from app.services.sets import require_catalog

if TYPE_CHECKING:
    from app.services.card_art import SameArtImages

log = logging.getLogger("flux.pricing")

TCGPLAYER = "TCGplayer (via TCGdex)"
CARDMARKET = "Cardmarket (via TCGdex)"
CARDMARKET_USD = "Cardmarket (via TCGdex), EUR→USD"
NO_PRICES_NOTE = "Для цієї картки немає ринкових цін у TCGdex."
GRADED_NOT_CONFIGURED_NOTE = "Ціни PSA 9/10 зараз недоступні: джерело цін грейдованих карток не налаштоване."
GRADED_UNAVAILABLE_NOTE = "Ціни PSA 9/10 тимчасово недоступні: джерело не відповіло. Спробуй пізніше."
GRADED_JAPANESE_NOTE = "Ціни PSA 9/10 для японських карток поки немає."
GRADED_NOT_FOUND_NOTE = "Для цієї картки немає цін PSA 9/10: замало продажів з грейдом."


class TcgdexPriceProvider:
    """Англійський каталог, а якщо такої картки там немає — японський (ID різні: 'sv03-065' і 'SV3-065').

    У японських карток TCGdex дає лише Cardmarket (EUR) — цього досить для ціни й портфеля."""

    def __init__(
        self,
        tcgdex: TcgdexClient,
        japanese: TcgdexClient | None = None,
        eur_usd_rate: float = 0,
        same_art: "SameArtImages | None" = None,
    ) -> None:
        self._tcgdex = tcgdex
        self._japanese = japanese
        self._eur_usd = eur_usd_rate
        self._same_art = same_art

    async def get_price(self, card_id: str) -> PriceResponse:
        card = await self._tcgdex.get_card(card_id)
        if card is not None:
            price = parse_price(card_id, card)
            if price.image is None and self._same_art and (art := await self._same_art.find(card, "en")):
                return price.model_copy(update={"image": art[0], "image_source": art[1]})
            return price
        if self._japanese and (card := await self._japanese.get_card(card_id)) is not None:
            price = parse_price(card_id, card)
            update: dict[str, Any] = {"lang": "ja", "raw": price.raw + usd_from_eur(price.raw, self._eur_usd)}
            # Перевидання без фото (напр. увесь M2a) — фото того самого арту з іншого випуску, з підписом.
            if price.image is None and self._same_art and (art := await self._same_art.find(card, "ja")):
                update["image"], update["image_source"] = art
            return price.model_copy(update=update)
        raise NotFoundError(f"Картку {card_id} не знайдено")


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
        trend=cardmarket_trend(pricing.get("cardmarket") or {}),
        notes=notes,
    )


TREND_FIELDS = ("avg1", "avg7", "avg30", "trend")
TREND_MIN_VALUES = 2  # з однієї ціни тренду не видно


def cardmarket_trend(cm: dict[str, Any]) -> CardmarketTrend | None:
    """Середні ціни Cardmarket за 1 / 7 / 30 днів — короткий тренд, доступний одразу, без власної історії.

    Якщо звичайних цін немає, беремо голо-варіант (`avg7-holo`…) — у старих голо-карток лише вони."""
    for suffix in ("", "-holo"):
        values = {f: cm.get(f + suffix) for f in TREND_FIELDS}
        if sum(v is not None for v in values.values()) >= TREND_MIN_VALUES:
            return CardmarketTrend(
                source=CARDMARKET, currency=cm.get("unit", "EUR"), updated=cm.get("updated"), **values
            )
    return None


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


def usd_from_eur(raw: list[PricePoint], rate: float) -> list[PricePoint]:
    """Японські картки мають лише Cardmarket (EUR), а портфель рахується в USD: орієнтовна ціна за курсом.

    Курс — з налаштувань (EUR_USD_RATE), не біржовий; джерело так і підписане. 0 — не перераховуємо."""
    if rate <= 0 or any(p.currency == "USD" for p in raw):
        return []

    def usd(value: float | None) -> float | None:
        return round(value * rate, 2) if value is not None else None

    return [
        PricePoint(
            source=CARDMARKET_USD,
            currency="USD",
            low=usd(p.low),
            market=usd(p.market),
            high=usd(p.high),
            updated=p.updated,
            variant=p.variant,
        )
        for p in raw
        if p.currency == "EUR" and p.market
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
        if price.lang == "ja":  # джерело PSA-цін знає лише англійські картки — не витрачаємо його кредити
            return price.model_copy(update={"notes": [*price.notes, GRADED_JAPANESE_NOTE]})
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
