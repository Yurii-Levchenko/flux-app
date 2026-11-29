"""Оцінка карток і портфеля за ринковими цінами. Чиста логіка, без IO — легко тестувати й перевикористати."""

from collections.abc import Sequence
from dataclasses import dataclass

from app.schemas import PricePoint, PriceResponse

PORTFOLIO_CURRENCY = "USD"
# Якщо варіант не вказано, беремо ціну в такому порядку (назви варіантів TCGplayer).
VARIANT_PRIORITY = (
    "holofoil",
    "normal",
    "reverseHolofoil",
    "1stEditionHolofoil",
    "1stEditionNormal",
    "unlimitedHolofoil",
)
GRADED_AS_RAW_NOTE = "Грейдовані картки поки оцінюємо за ціною raw: ціни PSA 9/10 ще не підключені."
UNPRICED_NOTE = "Частина карток без ціни в USD — вони не входять у загальну вартість."


def pick_price(price: PriceResponse, variant: str | None) -> PricePoint | None:
    """Одна ринкова ціна у валюті портфеля. Валюти не змішуємо: Cardmarket (EUR) у вартість не йде."""
    usable = [p for p in price.raw if p.currency == PORTFOLIO_CURRENCY and p.market]
    if not usable:
        return None
    if variant:
        exact = next((p for p in usable if p.variant == variant), None)
        if exact:
            return exact
    for name in VARIANT_PRIORITY:
        match = next((p for p in usable if p.variant == name), None)
        if match:
            return match
    return usable[0]


@dataclass(frozen=True)
class ItemValue:
    unit_value: float
    total_value: float
    pnl: float | None


def value_item(unit_price: float, quantity: int, purchase_price: float | None) -> ItemValue:
    total = round(unit_price * quantity, 2)
    pnl = None if purchase_price is None else round(total - purchase_price * quantity, 2)
    return ItemValue(unit_value=unit_price, total_value=total, pnl=pnl)


@dataclass(frozen=True)
class Position:
    """Мінімум даних позиції для підсумку портфеля."""

    quantity: int
    purchase_price: float | None
    total_value: float | None
    pnl: float | None
    graded: bool


@dataclass(frozen=True)
class PortfolioTotals:
    total_value: float
    total_cost: float | None
    pnl: float | None
    cards_count: int
    unpriced_items: int
    notes: list[str]


def summarize(positions: Sequence[Position]) -> PortfolioTotals:
    priced = [p.total_value for p in positions if p.total_value is not None]
    costs = [p.purchase_price * p.quantity for p in positions if p.purchase_price is not None]
    pnls = [p.pnl for p in positions if p.pnl is not None]

    notes = []
    if any(p.graded for p in positions):
        notes.append(GRADED_AS_RAW_NOTE)
    if len(priced) < len(positions):
        notes.append(UNPRICED_NOTE)

    return PortfolioTotals(
        total_value=round(sum(priced), 2),
        total_cost=round(sum(costs), 2) if costs else None,
        pnl=round(sum(pnls), 2) if pnls else None,
        cards_count=sum(p.quantity for p in positions),
        unpriced_items=len(positions) - len(priced),
        notes=notes,
    )
