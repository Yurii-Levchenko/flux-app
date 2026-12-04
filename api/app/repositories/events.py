"""Івенти, учасники, співорганізатори й анонси."""

from collections.abc import Iterable, Sequence
from dataclasses import dataclass
from datetime import datetime

from sqlalchemy import ColumnElement, Select, and_, func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.models import Event, EventAnnouncement, EventAttendee, EventCohost


@dataclass(frozen=True)
class EventQuery:
    viewer_id: str | None
    friend_ids: frozenset[str]
    starts_after: datetime | None = None
    starts_before: datetime | None = None
    city: str | None = None
    text: str | None = None
    categories: tuple[str, ...] = ()
    bbox: tuple[float, float, float, float] | None = None  # min_lat, min_lng, max_lat, max_lng
    scope: str = "all"
    host_id: str | None = None
    descending: bool = False
    limit: int = 50
    offset: int = 0


class EventRepository:
    def __init__(self, session: AsyncSession) -> None:
        self._session = session

    # ---------- Видимість ----------
    @staticmethod
    def visible(viewer_id: str | None, friend_ids: Iterable[str]) -> ColumnElement[bool]:
        """Хто бачить івент: публічний — усі; «друзям» — друзі хоста; будь-який — хост і ті, кого запрошено."""
        conditions = [Event.visibility == "public"]
        if viewer_id is not None:
            conditions.append(Event.host_id == viewer_id)
            conditions.append(Event.id.in_(select(EventAttendee.event_id).where(EventAttendee.user_id == viewer_id)))
            conditions.append(Event.id.in_(select(EventCohost.event_id).where(EventCohost.user_id == viewer_id)))
            friends = list(friend_ids)
            if friends:
                conditions.append(and_(Event.visibility == "friends", Event.host_id.in_(friends)))
        return or_(*conditions)

    def _filtered(self, q: EventQuery) -> Select[tuple[Event]]:
        stmt = select(Event).where(self.visible(q.viewer_id, q.friend_ids))
        if q.starts_after is not None:
            # Івент, який уже почався, але ще не закінчився, теж «майбутній».
            stmt = stmt.where(or_(Event.starts_at >= q.starts_after, Event.ends_at >= q.starts_after))
        if q.starts_before is not None:
            stmt = stmt.where(Event.starts_at < q.starts_before)
        if q.city:
            stmt = stmt.where(func.lower(Event.city) == q.city.strip().lower())
        if q.text:
            like = f"%{q.text.strip().lower()}%"
            stmt = stmt.where(
                or_(
                    func.lower(Event.title).like(like),
                    func.lower(Event.city).like(like),
                    func.lower(func.coalesce(Event.venue, "")).like(like),
                    func.lower(func.coalesce(Event.description, "")).like(like),
                )
            )
        if q.host_id is not None:
            stmt = stmt.where(Event.host_id == q.host_id)
        if q.categories:
            stmt = stmt.where(Event.category.in_(q.categories))
        if q.bbox is not None:
            min_lat, min_lng, max_lat, max_lng = q.bbox
            stmt = stmt.where(Event.lat.between(min_lat, max_lat), Event.lng.between(min_lng, max_lng))
        if q.viewer_id is not None and q.scope in ("going", "interested", "invited"):
            mine = select(EventAttendee.event_id).where(
                EventAttendee.user_id == q.viewer_id, EventAttendee.status == q.scope
            )
            stmt = stmt.where(Event.id.in_(mine))
        elif q.scope == "hosting":
            stmt = stmt.where(Event.host_id == q.viewer_id)
        return stmt

    async def search(self, q: EventQuery) -> tuple[Sequence[Event], int]:
        stmt = self._filtered(q)
        total = await self._session.scalar(select(func.count()).select_from(stmt.subquery())) or 0
        order = (Event.starts_at.desc(), Event.id.desc()) if q.descending else (Event.starts_at, Event.id)
        rows = (await self._session.scalars(stmt.order_by(*order).limit(q.limit).offset(q.offset))).all()
        return rows, total

    async def cities(
        self, viewer_id: str | None, friend_ids: Iterable[str], after: datetime
    ) -> list[tuple[str, int, float, float]]:
        stmt = (
            select(Event.city, func.count(Event.id), func.avg(Event.lat), func.avg(Event.lng))
            .where(self.visible(viewer_id, friend_ids), or_(Event.starts_at >= after, Event.ends_at >= after))
            .group_by(Event.city)
            .order_by(func.count(Event.id).desc(), Event.city)
        )
        return [(c, int(n), float(lat), float(lng)) for c, n, lat, lng in (await self._session.execute(stmt)).all()]

    async def get(self, event_id: int) -> Event | None:
        return await self._session.get(Event, event_id)

    async def get_visible(self, event_id: int, viewer_id: str | None, friend_ids: Iterable[str]) -> Event | None:
        stmt = select(Event).where(Event.id == event_id, self.visible(viewer_id, friend_ids))
        event: Event | None = await self._session.scalar(stmt)
        return event

    async def save(self, event: Event) -> Event:
        self._session.add(event)
        await self._session.commit()
        await self._session.refresh(event)
        return event

    async def delete(self, event: Event) -> None:
        await self._session.delete(event)
        await self._session.commit()

    # ---------- Учасники ----------
    async def counts(self, event_ids: Iterable[int]) -> dict[int, dict[str, int]]:
        ids = list(event_ids)
        if not ids:
            return {}
        stmt = (
            select(EventAttendee.event_id, EventAttendee.status, func.count())
            .where(EventAttendee.event_id.in_(ids))
            .group_by(EventAttendee.event_id, EventAttendee.status)
        )
        out: dict[int, dict[str, int]] = {}
        for event_id, status, n in (await self._session.execute(stmt)).all():
            out.setdefault(event_id, {})[status] = int(n)
        return out

    async def statuses(self, user_id: str, event_ids: Iterable[int]) -> dict[int, EventAttendee]:
        ids = list(event_ids)
        if not ids:
            return {}
        stmt = select(EventAttendee).where(EventAttendee.user_id == user_id, EventAttendee.event_id.in_(ids))
        return {a.event_id: a for a in await self._session.scalars(stmt)}

    async def going_among(self, event_ids: Iterable[int], user_ids: Iterable[str]) -> dict[int, list[str]]:
        ids, users = list(event_ids), list(user_ids)
        if not ids or not users:
            return {}
        stmt = (
            select(EventAttendee.event_id, EventAttendee.user_id)
            .where(
                EventAttendee.event_id.in_(ids),
                EventAttendee.user_id.in_(users),
                EventAttendee.status == "going",
            )
            .order_by(EventAttendee.created_at)
        )
        out: dict[int, list[str]] = {}
        for event_id, user_id in (await self._session.execute(stmt)).all():
            out.setdefault(event_id, []).append(user_id)
        return out

    async def going(self, event_id: int, limit: int = 50) -> list[str]:
        stmt = (
            select(EventAttendee.user_id)
            .where(EventAttendee.event_id == event_id, EventAttendee.status == "going")
            .order_by(EventAttendee.created_at)
            .limit(limit)
        )
        return list((await self._session.scalars(stmt)).all())

    async def attendee(self, event_id: int, user_id: str) -> EventAttendee | None:
        stmt = select(EventAttendee).where(EventAttendee.event_id == event_id, EventAttendee.user_id == user_id)
        row: EventAttendee | None = await self._session.scalar(stmt)
        return row

    async def save_attendee(self, row: EventAttendee) -> EventAttendee:
        self._session.add(row)
        await self._session.commit()
        return row

    async def remove_attendee(self, row: EventAttendee) -> None:
        await self._session.delete(row)
        await self._session.commit()

    # ---------- Співорганізатори ----------
    async def cohosts(self, event_id: int) -> list[str]:
        stmt = select(EventCohost.user_id).where(EventCohost.event_id == event_id).order_by(EventCohost.created_at)
        return list((await self._session.scalars(stmt)).all())

    async def cohost(self, event_id: int, user_id: str) -> EventCohost | None:
        stmt = select(EventCohost).where(EventCohost.event_id == event_id, EventCohost.user_id == user_id)
        row: EventCohost | None = await self._session.scalar(stmt)
        return row

    async def save_cohost(self, row: EventCohost) -> None:
        self._session.add(row)
        await self._session.commit()

    async def remove_cohost(self, row: EventCohost) -> None:
        await self._session.delete(row)
        await self._session.commit()

    # ---------- Анонси ----------
    async def announcements(self, event_id: int, limit: int | None = None) -> list[EventAnnouncement]:
        stmt = (
            select(EventAnnouncement)
            .where(EventAnnouncement.event_id == event_id)
            .order_by(EventAnnouncement.created_at.desc(), EventAnnouncement.id.desc())
            .limit(limit)
        )
        return list((await self._session.scalars(stmt)).all())

    async def announcements_count(self, event_id: int) -> int:
        stmt = select(func.count()).where(EventAnnouncement.event_id == event_id)
        return int(await self._session.scalar(stmt) or 0)

    async def announcement(self, event_id: int, announcement_id: int) -> EventAnnouncement | None:
        stmt = select(EventAnnouncement).where(
            EventAnnouncement.id == announcement_id, EventAnnouncement.event_id == event_id
        )
        row: EventAnnouncement | None = await self._session.scalar(stmt)
        return row

    async def save_announcement(self, row: EventAnnouncement) -> EventAnnouncement:
        self._session.add(row)
        await self._session.commit()
        await self._session.refresh(row)
        return row

    async def delete_announcement(self, row: EventAnnouncement) -> None:
        await self._session.delete(row)
        await self._session.commit()
