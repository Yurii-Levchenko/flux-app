"""Портфель користувача: зберігання карток і оцінка вартості колекції за поточними цінами."""
import asyncio
from datetime import datetime, timezone

import httpx

from app import db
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
VARIANT_PRIORITY = ["holofoil", "normal", "reverseHolofoil", "1stEditionHolofoil", "1stEditionNormal", "unlimitedHolofoil"]

_COLUMNS = "id, card_id, name, set_name, image, quantity, purchase_price, condition, grade_company, grade, variant, added_at"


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


async def add_item(user_id: str, data: PortfolioItemCreate) -> PortfolioItem:
    # Перевіряємо, що картка існує, і беремо назву, сет і зображення з каталогу.
    price = await pricing.get_price(data.card_id)  # CardNotFound / httpx.HTTPError — обробляє main.py
    added_at = datetime.now(timezone.utc).isoformat(timespec="seconds")
    with db.connect() as conn:
        cur = conn.execute(
            """INSERT INTO portfolio_items
               (user_id, card_id, name, set_name, image, quantity, purchase_price, condition, grade_company, grade, variant, added_at)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
            (
                user_id,
                data.card_id,
                price.name,
                price.set_name,
                price.image,
                data.quantity,
                data.purchase_price,
                data.condition,
                data.grade_company,
                data.grade,
                data.variant,
                added_at,
            ),
        )
        item_id = cur.lastrowid
    return _with_value(_get_row(user_id, item_id), price)


def update_item(user_id: str, item_id: int, data: PortfolioItemUpdate) -> None:
    changes = data.model_dump(exclude_unset=True)
    _get_row(user_id, item_id)  # 404, якщо чужа або неіснуюча
    if not changes:
        return
    cols = ", ".join(f"{k} = ?" for k in changes)
    with db.connect() as conn:
        conn.execute(f"UPDATE portfolio_items SET {cols} WHERE id = ? AND user_id = ?", (*changes.values(), item_id, user_id))


def delete_item(user_id: str, item_id: int) -> None:
    with db.connect() as conn:
        cur = conn.execute("DELETE FROM portfolio_items WHERE id = ? AND user_id = ?", (item_id, user_id))
    if cur.rowcount == 0:
        raise ItemNotFound(item_id)


async def get_item(user_id: str, item_id: int) -> PortfolioItem:
    row = _get_row(user_id, item_id)
    return _with_value(row, await _safe_price(row["card_id"]))


async def get_portfolio(user_id: str) -> PortfolioResponse:
    with db.connect() as conn:
        rows = conn.execute(
            f"SELECT {_COLUMNS} FROM portfolio_items WHERE user_id = ? ORDER BY added_at DESC, id DESC", (user_id,)
        ).fetchall()

    card_ids = sorted({r["card_id"] for r in rows})
    prices = dict(zip(card_ids, await asyncio.gather(*(_safe_price(c) for c in card_ids))))
    items = [_with_value(r, prices[r["card_id"]]) for r in rows]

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
        total_value=round(sum(i.total_value for i in priced), 2),
        total_cost=round(sum(i.purchase_price * i.quantity for i in with_cost), 2) if with_cost else None,
        pnl=round(sum(i.pnl for i in with_pnl), 2) if with_pnl else None,
        cards_count=sum(i.quantity for i in items),
        unpriced_items=len(items) - len(priced),
        notes=notes,
    )


def _get_row(user_id: str, item_id: int):
    with db.connect() as conn:
        row = conn.execute(
            f"SELECT {_COLUMNS} FROM portfolio_items WHERE id = ? AND user_id = ?", (item_id, user_id)
        ).fetchone()
    if row is None:
        raise ItemNotFound(item_id)
    return row


async def _safe_price(card_id: str) -> PriceResponse | None:
    """Під час перегляду портфеля недоступне джерело цін не повинно ламати весь список."""
    try:
        return await pricing.get_price(card_id)
    except (pricing.CardNotFound, httpx.HTTPError):
        return None


def _with_value(row, price: PriceResponse | None) -> PortfolioItem:
    item = PortfolioItem(**dict(row))
    point = pick_price(price, item.variant) if price else None
    if point:
        item.unit_value = point.market
        item.total_value = round(point.market * item.quantity, 2)
        item.price_source = point.source
        item.price_updated = point.updated
        if item.purchase_price is not None:
            item.pnl = round(item.total_value - item.purchase_price * item.quantity, 2)
    return item
