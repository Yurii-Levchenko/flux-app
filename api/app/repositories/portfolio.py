from collections.abc import Sequence
from typing import Any

from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.models import PortfolioItem


async def list_for_user(session: AsyncSession, user_id: str) -> Sequence[PortfolioItem]:
    stmt = (
        select(PortfolioItem)
        .where(PortfolioItem.user_id == user_id)
        .order_by(PortfolioItem.created_at.desc(), PortfolioItem.id.desc())
    )
    return (await session.scalars(stmt)).all()


async def get(session: AsyncSession, user_id: str, item_id: int) -> PortfolioItem | None:
    item = await session.get(PortfolioItem, item_id)
    return item if item is not None and item.user_id == user_id else None


async def add(session: AsyncSession, item: PortfolioItem) -> PortfolioItem:
    session.add(item)
    await session.commit()
    await session.refresh(item)
    return item


async def update(session: AsyncSession, item: PortfolioItem, changes: dict[str, Any]) -> PortfolioItem:
    for field, value in changes.items():
        setattr(item, field, value)
    await session.commit()
    await session.refresh(item)
    return item


async def remove(session: AsyncSession, user_id: str, item_id: int) -> bool:
    result = await session.execute(
        delete(PortfolioItem).where(PortfolioItem.id == item_id, PortfolioItem.user_id == user_id)
    )
    await session.commit()
    return bool(result.rowcount)  # type: ignore[attr-defined]
