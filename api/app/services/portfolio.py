"""Портфель: картки користувача і їхня вартість за поточними цінами."""

import asyncio
from collections.abc import Iterable

from app.core.errors import AppError, NotFoundError
from app.core.time import iso
from app.db.models import PortfolioItem as PortfolioRow
from app.domain.valuation import Position, pick_price, summarize, value_item
from app.repositories.portfolio import PortfolioRepository
from app.schemas import (
    PortfolioItem,
    PortfolioItemCreate,
    PortfolioItemUpdate,
    PortfolioResponse,
    PriceResponse,
)
from app.services.activity import ActivityTracker, Event, NullTracker
from app.services.ports import PriceProvider

ITEM_NOT_FOUND = "Позицію не знайдено"
# Скільки цін одночасно запитуємо для великої колекції.
PRICE_CONCURRENCY = 10


class PortfolioService:
    def __init__(
        self, repo: PortfolioRepository, prices: PriceProvider, activity: ActivityTracker | None = None
    ) -> None:
        self._repo = repo
        self._prices = prices
        self._activity = activity or NullTracker()

    async def add_item(self, user_id: str, data: PortfolioItemCreate) -> PortfolioItem:
        # Перевіряємо, що картка існує, і беремо назву, сет і зображення з каталогу.
        try:
            price = await self._prices.get_price(data.card_id)
        except NotFoundError as e:
            raise NotFoundError(f"Картку {data.card_id} не знайдено в каталозі") from e
        row = PortfolioRow(
            user_id=user_id, name=price.name, set_name=price.set_name, image=price.image, **data.model_dump()
        )
        self._activity.track(Event.PORTFOLIO_ITEM_ADDED, user_id, {"condition": data.condition})
        return to_schema(await self._repo.add(row), price)  # один commit: позиція + подія

    async def get_item(self, user_id: str, item_id: int) -> PortfolioItem:
        row = await self._get_row(user_id, item_id)
        return to_schema(row, await self._safe_price(row.card_id))

    async def update_item(self, user_id: str, item_id: int, data: PortfolioItemUpdate) -> PortfolioItem:
        row = await self._get_row(user_id, item_id)
        row = await self._repo.update(row, data.model_dump(exclude_unset=True))
        return to_schema(row, await self._safe_price(row.card_id))

    async def delete_item(self, user_id: str, item_id: int) -> None:
        self._activity.track(Event.PORTFOLIO_ITEM_REMOVED, user_id)
        if not await self._repo.remove(user_id, item_id):
            raise NotFoundError(ITEM_NOT_FOUND)

    async def get_portfolio(self, user_id: str) -> PortfolioResponse:
        rows = await self._repo.list_for_user(user_id)
        prices = await self._prices_for(r.card_id for r in rows)
        items = [to_schema(r, prices.get(r.card_id)) for r in rows]
        totals = summarize(
            [
                Position(
                    quantity=i.quantity,
                    purchase_price=i.purchase_price,
                    total_value=i.total_value,
                    pnl=i.pnl,
                    graded=i.condition == "graded",
                )
                for i in items
            ]
        )
        return PortfolioResponse(
            items=items,
            total_value=totals.total_value,
            total_cost=totals.total_cost,
            pnl=totals.pnl,
            cards_count=totals.cards_count,
            unpriced_items=totals.unpriced_items,
            notes=totals.notes,
        )

    async def _get_row(self, user_id: str, item_id: int) -> PortfolioRow:
        row = await self._repo.get(user_id, item_id)
        if row is None:
            raise NotFoundError(ITEM_NOT_FOUND)
        return row

    async def _prices_for(self, card_ids: Iterable[str]) -> dict[str, PriceResponse | None]:
        unique = sorted(set(card_ids))
        semaphore = asyncio.Semaphore(PRICE_CONCURRENCY)

        async def one(card_id: str) -> PriceResponse | None:
            async with semaphore:
                return await self._safe_price(card_id)

        return dict(zip(unique, await asyncio.gather(*(one(c) for c in unique)), strict=True))

    async def _safe_price(self, card_id: str) -> PriceResponse | None:
        """Під час перегляду портфеля недоступне джерело цін не повинно ламати весь список."""
        try:
            return await self._prices.get_price(card_id)
        except AppError:
            return None


def to_schema(row: PortfolioRow, price: PriceResponse | None) -> PortfolioItem:
    item = PortfolioItem(
        id=row.id,
        card_id=row.card_id,
        name=row.name,
        set_name=row.set_name,
        image=row.image,
        quantity=row.quantity,
        purchase_price=row.purchase_price,
        condition="graded" if row.condition == "graded" else "raw",
        grade_company=row.grade_company,
        grade=row.grade,
        variant=row.variant,
        added_at=iso(row.created_at),
    )
    point = pick_price(price, item.variant) if price else None
    if point is None or point.market is None:
        return item
    value = value_item(point.market, item.quantity, item.purchase_price)
    return item.model_copy(
        update={
            "unit_value": value.unit_value,
            "total_value": value.total_value,
            "pnl": value.pnl,
            "price_source": point.source,
            "price_updated": point.updated,
        }
    )
