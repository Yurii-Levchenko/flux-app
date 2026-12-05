from collections.abc import Sequence
from datetime import date

from sqlalchemy import select, union
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.models import CardMark, PortfolioItem, PriceSnapshot

TRACKED_LIMIT = 5000  # запобіжник: щоденний прохід не має розростатися без меж


class PriceSnapshotRepository:
    def __init__(self, session: AsyncSession) -> None:
        self._session = session

    async def has_day(self, card_id: str, day: date) -> bool:
        stmt = select(PriceSnapshot.id).where(PriceSnapshot.card_id == card_id, PriceSnapshot.day == day).limit(1)
        return await self._session.scalar(stmt) is not None

    async def cards_on(self, day: date) -> set[str]:
        return set((await self._session.scalars(select(PriceSnapshot.card_id).where(PriceSnapshot.day == day))).all())

    async def add(self, snapshots: Sequence[PriceSnapshot]) -> bool:
        """False — за цей день картку вже записав паралельний запит (унікальний ключ), нічого не додано."""
        self._session.add_all(snapshots)
        try:
            await self._session.commit()
        except IntegrityError:
            await self._session.rollback()
            return False
        return True

    async def history(self, card_id: str, since: date) -> Sequence[PriceSnapshot]:
        stmt = (
            select(PriceSnapshot)
            .where(PriceSnapshot.card_id == card_id, PriceSnapshot.day >= since)
            .order_by(PriceSnapshot.day)
        )
        return (await self._session.scalars(stmt)).all()

    async def tracked_card_ids(self) -> list[str]:
        """Картки Pokémon з колекцій і вішлістів/тегів — їхню ціну записуємо щодня, навіть якщо ніхто не відкрив."""
        owned = select(PortfolioItem.card_id).where(PortfolioItem.category == "pokemon")
        marked = select(CardMark.card_id)
        ids = union(owned, marked).subquery()
        stmt = select(ids.c.card_id).order_by(ids.c.card_id).limit(TRACKED_LIMIT)
        return list((await self._session.scalars(stmt)).all())
