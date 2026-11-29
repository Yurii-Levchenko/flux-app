from collections.abc import Mapping, Sequence
from typing import Any

from sqlalchemy import delete, select
from sqlalchemy.engine import CursorResult
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.models import PortfolioItem


class PortfolioRepository:
    def __init__(self, session: AsyncSession) -> None:
        self._session = session

    async def list_for_user(self, user_id: str) -> Sequence[PortfolioItem]:
        stmt = (
            select(PortfolioItem)
            .where(PortfolioItem.user_id == user_id)
            .order_by(PortfolioItem.created_at.desc(), PortfolioItem.id.desc())
        )
        return (await self._session.scalars(stmt)).all()

    async def get(self, user_id: str, item_id: int) -> PortfolioItem | None:
        item = await self._session.get(PortfolioItem, item_id)
        return item if item is not None and item.user_id == user_id else None

    async def add(self, item: PortfolioItem) -> PortfolioItem:
        self._session.add(item)
        await self._session.commit()
        await self._session.refresh(item)
        return item

    async def update(self, item: PortfolioItem, changes: Mapping[str, Any]) -> PortfolioItem:
        for field, value in changes.items():
            setattr(item, field, value)
        await self._session.commit()
        await self._session.refresh(item)
        return item

    async def remove(self, user_id: str, item_id: int) -> bool:
        result = await self._session.execute(
            delete(PortfolioItem).where(PortfolioItem.id == item_id, PortfolioItem.user_id == user_id)
        )
        await self._session.commit()
        return isinstance(result, CursorResult) and result.rowcount > 0
