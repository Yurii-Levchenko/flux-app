"""Ціни з TCGdex: raw — TCGplayer (USD) і Cardmarket (EUR). Грейдовані (PSA 9/10) — ще не підключені."""

from typing import Any

from app.core.errors import NotFoundError
from app.integrations.tcgdex import Card, TcgdexClient
from app.schemas import PricePoint, PriceResponse

TCGPLAYER = "TCGplayer (via TCGdex)"
CARDMARKET = "Cardmarket (via TCGdex)"
NO_PRICES_NOTE = "Для цієї картки немає ринкових цін у TCGdex."
GRADED_TODO_NOTE = "Ціни грейдованих карток (PSA 9/10) ще не підключені — TODO: JustTCG / PokemonPriceTracker."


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
    notes = ([] if raw else [NO_PRICES_NOTE]) + [GRADED_TODO_NOTE]
    return PriceResponse(
        card_id=card_id,
        name=card.get("name", card_id),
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
