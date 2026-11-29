"""Портфель: картки користувача і оцінка вартості колекції за поточними цінами."""

import asyncio
from datetime import UTC, datetime

import httpx
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.models import PortfolioItem as PortfolioItemRow
from app.repositories import portfolio as repo
from app.schemas import (
    PortfolioItem,
    PortfolioItemCreate,
    PortfolioItemUpdate,
    PortfolioResponse,
    PricePoint,
    PriceResponse,
)
from app.services import pricing

# Якщо варіант не вказано, беремо ціну в такому порядку (назви варіантів TCGplayer).
VARIANT_PRIORITY = [
    "holofoil",
    "normal",
    "reverseHolofoil",
    "1stEditionHolofoil",
    "1stEditionNormal",
    "unlimitedHolofoil",
]


class ItemNotFound(Exception):
    pass


def pick_price(price: PriceResponse, variant: str | None) -> PricePoint | None:
    """Обирає одну ціну в USD. Валюти не змішуємо: Cardmarket (EUR) у вартість портфеля не йде."""
    usd = [p for p in price.raw if p.currency == "USD" and p.market]
    if not usd:
        return None
    if variant:
        for p in usd:
            if p.variant == variant:
                return p
    for name in VARIANT_PRIORITY:
        for p in usd:
            if p.variant == name:
                return p
    return usd[0]


async def add_item(session: AsyncSession, user_id: str, data: PortfolioItemCreate) -> PortfolioItem:
    # Перевіряємо, що картка існує, і беремо назву, сет і зображення з каталогу.
    price = await pricing.get_price(data.card_id)  # CardNotFound / httpx.HTTPError — обробляє роут
    row = PortfolioItemRow(
        user_id=user_id,
        name=price.name,
        set_name=price.set_name,
        image=price.image,
        **data.model_dump(),
    )
    row = await repo.add(session, row)
    return to_schema(row, price)


async def update_item(session: AsyncSession, user_id: str, item_id: int, data: PortfolioItemUpdate) -> PortfolioItem:
    row = await repo.get(session, user_id, item_id)
    if row is None:
        raise ItemNotFound(item_id)
    row = await repo.update(session, row, data.model_dump(exclude_unset=True))
    return to_schema(row, await _safe_price(row.card_id))


async def delete_item(session: AsyncSession, user_id: str, item_id: int) -> None:
    if not await repo.remove(session, user_id, item_id):
        raise ItemNotFound(item_id)


async def get_item(session: AsyncSession, user_id: str, item_id: int) -> PortfolioItem:
    row = await repo.get(session, user_id, item_id)
    if row is None:
        raise ItemNotFound(item_id)
    return to_schema(row, await _safe_price(row.card_id))


async def get_portfolio(session: AsyncSession, user_id: str) -> PortfolioResponse:
    rows = await repo.list_for_user(session, user_id)
    card_ids = sorted({r.card_id for r in rows})
    prices = dict(zip(card_ids, await asyncio.gather(*(_safe_price(c) for c in card_ids)), strict=True))
    items = [to_schema(r, prices[r.card_id]) for r in rows]

    priced = [i for i in items if i.total_value is not None]
    with_cost = [i for i in items if i.purchase_price is not None]
    with_pnl = [i for i in items if i.pnl is not None]

    notes = []
    if any(i.condition == "graded" for i in items):
        notes.append("Грейдовані картки поки оцінюємо за ціною raw: ціни PSA 9/10 ще не підключені.")
    if len(priced) < len(items):
        notes.append("Частина карток без ціни в USD — вони не входять у загальну вартість.")

    return PortfolioResponse(
        items=items,
        total_value=round(sum(i.total_value or 0 for i in priced), 2),
        total_cost=round(sum((i.purchase_price or 0) * i.quantity for i in with_cost), 2) if with_cost else None,
        pnl=round(sum(i.pnl or 0 for i in with_pnl), 2) if with_pnl else None,
        cards_count=sum(i.quantity for i in items),
        unpriced_items=len(items) - len(priced),
        notes=notes,
    )


async def _safe_price(card_id: str) -> PriceResponse | None:
    """Під час перегляду портфеля недоступне джерело цін не повинно ламати весь список."""
    try:
        return await pricing.get_price(card_id)
    except (pricing.CardNotFound, httpx.HTTPError):
        return None


def to_schema(row: PortfolioItemRow, price: PriceResponse | None) -> PortfolioItem:
    item = PortfolioItem(
        id=row.id,
        card_id=row.card_id,
        name=row.name,
        set_name=row.set_name,
        image=row.image,
        quantity=row.quantity,
        purchase_price=row.purchase_price,
        condition=row.condition,  # type: ignore[arg-type]
        grade_company=row.grade_company,
        grade=row.grade,
        variant=row.variant,
        added_at=_utc(row.created_at).isoformat(timespec="seconds"),
    )
    point = pick_price(price, item.variant) if price else None
    if point and point.market is not None:
        item.unit_value = point.market
        item.total_value = round(point.market * item.quantity, 2)
        item.price_source = point.source
        item.price_updated = point.updated
        if item.purchase_price is not None:
            item.pnl = round(item.total_value - item.purchase_price * item.quantity, 2)
    return item


def _utc(dt: datetime) -> datetime:
    """SQLite повертає дату без часової зони; зберігаємо завжди UTC."""
    return dt if dt.tzinfo else dt.replace(tzinfo=UTC)
