"""Портфель: картки користувача і їхня вартість за поточними цінами."""

import asyncio
from collections.abc import Iterable, Mapping

from app.core.errors import AppError, NotFoundError
from app.core.time import iso
from app.db.models import PortfolioItem as PortfolioRow
from app.domain.valuation import Position, pick_price, summarize, value_item
from app.repositories.portfolio import PortfolioRepository
from app.schemas import (
    PortfolioItem,
    PortfolioItemCreate,
    PortfolioResponse,
    PriceResponse,
    TcgCategory,
)
from app.services.activity import ActivityTracker, Event, NullTracker
from app.services.ports import PriceProvider, SetCatalog
from app.services.sets import require_catalog

ITEM_NOT_FOUND = "Позицію не знайдено"
# Скільки цін одночасно запитуємо для великої колекції.
PRICE_CONCURRENCY = 10
PriceKey = tuple[str, str]  # (категорія, card_id)


class PortfolioService:
    def __init__(
        self,
        repo: PortfolioRepository,
        prices: PriceProvider,
        activity: ActivityTracker | None = None,
        catalogs: Mapping[TcgCategory, SetCatalog] | None = None,
    ) -> None:
        self._repo = repo
        self._prices = prices  # Pokémon: лише raw з TCGdex — без кредитів джерела PSA-цін
        self._activity = activity or NullTracker()
        self._catalogs = catalogs or {}

    async def _price(self, category: str, card_id: str) -> PriceResponse:
        if category == "pokemon":
            return await self._prices.get_price(card_id)
        return await require_catalog(self._catalogs, category).get_price(card_id)  # type: ignore[arg-type]

    async def add_item(self, user_id: str, data: PortfolioItemCreate) -> PortfolioItem:
        # Перевіряємо, що картка існує, і беремо назву, сет і зображення з каталогу її категорії.
        try:
            price = await self._price(data.category, data.card_id)
        except NotFoundError as e:
            raise NotFoundError(f"Картку {data.card_id} не знайдено в каталозі") from e
        row = PortfolioRow(
            user_id=user_id, name=price.name, set_name=price.set_name, image=price.image, **data.model_dump()
        )
        self._activity.track(
            Event.PORTFOLIO_ITEM_ADDED, user_id, {"condition": data.condition, "category": data.category}
        )
        return to_schema(await self._repo.add(row), price)  # один commit: позиція + подія

    async def delete_item(self, user_id: str, item_id: int) -> None:
        self._activity.track(Event.PORTFOLIO_ITEM_REMOVED, user_id)
        if not await self._repo.remove(user_id, item_id):
            raise NotFoundError(ITEM_NOT_FOUND)

    async def get_portfolio(self, user_id: str, category: TcgCategory | None = None) -> PortfolioResponse:
        rows = await self._repo.list_for_user(user_id, category)
        prices = await self._prices_for((r.category, r.card_id) for r in rows)
        items = [to_schema(r, prices.get((r.category, r.card_id))) for r in rows]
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

    async def _prices_for(self, keys: Iterable[PriceKey]) -> dict[PriceKey, PriceResponse | None]:
        unique = sorted(set(keys))
        semaphore = asyncio.Semaphore(PRICE_CONCURRENCY)

        async def one(key: PriceKey) -> PriceResponse | None:
            async with semaphore:
                return await self._safe_price(*key)

        return dict(zip(unique, await asyncio.gather(*(one(k) for k in unique)), strict=True))

    async def _safe_price(self, category: str, card_id: str) -> PriceResponse | None:
        """Під час перегляду портфеля недоступне джерело цін не повинно ламати весь список."""
        try:
            return await self._price(category, card_id)
        except AppError:
            return None


def to_schema(row: PortfolioRow, price: PriceResponse | None) -> PortfolioItem:
    item = PortfolioItem(
        id=row.id,
        card_id=row.card_id,
        category=row.category,  # type: ignore[arg-type]  # check-обмеження в БД гарантує допустиме значення
        name=row.name,
        set_name=row.set_name,
        image=row.image,
        quantity=row.quantity,
        purchase_price=row.purchase_price,
        condition="graded" if row.condition == "graded" else "raw",
        grade_company=row.grade_company,
        grade=row.grade,
        variant=row.variant,
        raw_condition=row.raw_condition,  # type: ignore[arg-type]  # пише лише валідована схема
        acquired_on=row.acquired_on.isoformat() if row.acquired_on else None,
        note=row.note,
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
