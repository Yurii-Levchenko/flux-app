from collections.abc import Sequence

from sqlalchemy import delete, select, update
from sqlalchemy.engine import CursorResult
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.models import PortfolioItem


class PortfolioRepository:
    def __init__(self, session: AsyncSession) -> None:
        self._session = session

    async def list_for_user(self, user_id: str, category: str | None = None) -> Sequence[PortfolioItem]:
        stmt = (
            select(PortfolioItem)
            .where(PortfolioItem.user_id == user_id)
            .order_by(PortfolioItem.created_at.desc(), PortfolioItem.id.desc())
        )
        if category is not None:
            stmt = stmt.where(PortfolioItem.category == category)
        return (await self._session.scalars(stmt)).all()

    async def add(self, item: PortfolioItem) -> PortfolioItem:
        self._session.add(item)
        await self._session.commit()
        await self._session.refresh(item)
        return item

    async def remove(self, user_id: str, item_id: int) -> bool:
        result = await self._session.execute(
            delete(PortfolioItem).where(PortfolioItem.id == item_id, PortfolioItem.user_id == user_id)
        )
        await self._session.commit()
        return isinstance(result, CursorResult) and result.rowcount > 0

    async def move_all(self, from_user_id: str, to_user_id: str) -> int:
        """Переносить усі картки одного користувача іншому (колекція з пристрою → акаунт)."""
        result = await self._session.execute(
            update(PortfolioItem).where(PortfolioItem.user_id == from_user_id).values(user_id=to_user_id)
        )
        await self._session.commit()
        return result.rowcount if isinstance(result, CursorResult) else 0
