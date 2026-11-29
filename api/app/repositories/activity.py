from dataclasses import dataclass
from datetime import datetime

from sqlalchemy import distinct, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.models import ActivityEvent


@dataclass(frozen=True)
class EventStat:
    name: str
    events: int
    users: int


class ActivityRepository:
    def __init__(self, session: AsyncSession) -> None:
        self._session = session

    async def stats_since(self, since: datetime) -> list[EventStat]:
        stmt = (
            select(ActivityEvent.name, func.count(ActivityEvent.id), func.count(distinct(ActivityEvent.user_id)))
            .where(ActivityEvent.created_at >= since)
            .group_by(ActivityEvent.name)
            .order_by(ActivityEvent.name)
        )
        return [
            EventStat(name, int(events), int(users))
            for name, events, users in (await self._session.execute(stmt)).all()
        ]

    async def active_users_since(self, since: datetime) -> int:
        stmt = select(func.count(distinct(ActivityEvent.user_id))).where(
            ActivityEvent.created_at >= since, ActivityEvent.user_id.is_not(None)
        )
        return int(await self._session.scalar(stmt) or 0)
