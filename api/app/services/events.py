"""Івенти спільноти (як Luma): стрічка, карта, міста, створення й редагування, RSVP, запрошення друзів,
співорганізатори й анонси."""

from collections.abc import Sequence
from datetime import UTC, datetime, timedelta

from sqlalchemy.exc import IntegrityError

from app.core.errors import BadRequestError, ConflictError, ForbiddenError, NotFoundError
from app.core.time import as_utc, iso
from app.db.models import Event, EventAnnouncement, EventAttendee, EventCohost, Profile
from app.repositories.events import EventQuery, EventRepository
from app.repositories.social import FriendshipRepository, ProfileRepository
from app.schemas.social import (
    AnnouncementCreate,
    AnnouncementListResponse,
    AnnouncementOut,
    CityCount,
    EventCreate,
    EventDetail,
    EventListResponse,
    EventScope,
    EventSummary,
    EventUpdate,
    InviteRequest,
    InviteResponse,
    ProfileOut,
    RsvpRequest,
)
from app.services.activity import ActivityTracker, NullTracker
from app.services.activity import Event as Activity

EVENT_NOT_FOUND = "Івент не знайдено"
ANNOUNCEMENTS_PREVIEW = 3
FRIENDS_PREVIEW = 5
# Івент без часу завершення вважаємо «ще триває» стільки годин після початку.
DEFAULT_DURATION = timedelta(hours=4)
MAX_PAGE = 100


def _profile(p: Profile | None) -> ProfileOut:
    if p is None:  # хост видалив профіль, але не акаунт — показуємо нейтрально
        return ProfileOut(handle="unknown", display_name="Collector")
    return ProfileOut(handle=p.handle, display_name=p.display_name, city=p.city, bio=p.bio)


class EventService:
    def __init__(
        self,
        events: EventRepository,
        profiles: ProfileRepository,
        friendships: FriendshipRepository,
        activity: ActivityTracker | None = None,
    ) -> None:
        self._events = events
        self._profiles = profiles
        self._friendships = friendships
        self._activity = activity or NullTracker()

    async def _friends(self, viewer_id: str | None) -> frozenset[str]:
        return frozenset(await self._friendships.friend_ids(viewer_id)) if viewer_id else frozenset()

    # ---------- Читання ----------
    async def list_events(
        self,
        viewer_id: str | None,
        *,
        scope: EventScope = "all",
        city: str | None = None,
        text: str | None = None,
        categories: Sequence[str] = (),
        bbox: tuple[float, float, float, float] | None = None,
        starts_after: datetime | None = None,
        starts_before: datetime | None = None,
        limit: int = 50,
        offset: int = 0,
        now: datetime | None = None,
    ) -> EventListResponse:
        now = now or datetime.now(UTC)
        if scope != "all" and viewer_id is None:
            return EventListResponse(items=[], total=0)
        past = scope == "past"
        query = EventQuery(
            viewer_id=viewer_id,
            friend_ids=await self._friends(viewer_id),
            starts_after=None if past else (starts_after or now - DEFAULT_DURATION),
            starts_before=now if past else starts_before,
            city=city,
            text=text,
            categories=tuple(categories),
            bbox=bbox,
            scope="going" if past else scope,
            descending=past,
            limit=min(max(limit, 1), MAX_PAGE),
            offset=max(offset, 0),
        )
        rows, total = await self._events.search(query)
        return EventListResponse(items=await self._summaries(rows, viewer_id, query.friend_ids), total=total)

    async def cities(self, viewer_id: str | None, now: datetime | None = None) -> list[CityCount]:
        now = now or datetime.now(UTC)
        rows = await self._events.cities(viewer_id, await self._friends(viewer_id), now - DEFAULT_DURATION)
        return [CityCount(city=c, count=n, lat=lat, lng=lng) for c, n, lat, lng in rows]

    async def detail(self, viewer_id: str | None, event_id: int) -> EventDetail:
        friends = await self._friends(viewer_id)
        event = await self._events.get_visible(event_id, viewer_id, friends)
        if event is None:
            raise NotFoundError(EVENT_NOT_FOUND)
        return await self._detail(event, viewer_id, friends)

    async def hosted_by(self, viewer_id: str | None, host_id: str) -> list[EventSummary]:
        friends = await self._friends(viewer_id)
        query = EventQuery(
            viewer_id=viewer_id,
            friend_ids=friends,
            starts_after=datetime.now(UTC) - DEFAULT_DURATION,
            host_id=host_id,
            limit=20,
        )
        rows, _ = await self._events.search(query)
        return await self._summaries(rows, viewer_id, friends)

    # ---------- Запис ----------
    async def create(self, user_id: str, data: EventCreate) -> EventDetail:
        await self._ensure_profile(user_id)
        event = Event(host_id=user_id, **data.model_dump())
        event = await self._events.save(event)
        # Хост автоматично «йде» — як у Luma.
        await self._events.save_attendee(EventAttendee(event_id=event.id, user_id=user_id, status="going"))
        self._activity.track(
            Activity.EVENT_CREATED, user_id, {"category": event.category, "visibility": event.visibility}
        )
        await self._activity.commit()
        return await self._detail(event, user_id, await self._friends(user_id))

    async def update(self, user_id: str, event_id: int, data: EventUpdate) -> EventDetail:
        event = await self._own(user_id, event_id)
        changes = data.model_dump(exclude_unset=True)
        for field in ("title", "category", "starts_at", "city", "lat", "lng", "visibility", "cover"):
            if field in changes and changes[field] is None:
                raise BadRequestError(f"Поле {field} не може бути порожнім")
        for key, value in changes.items():
            setattr(event, key, value)
        if event.ends_at is not None and as_utc(event.ends_at) <= as_utc(event.starts_at):
            raise BadRequestError("Кінець має бути пізніше за початок")
        event = await self._events.save(event)
        return await self._detail(event, user_id, await self._friends(user_id))

    async def delete(self, user_id: str, event_id: int) -> None:
        await self._events.delete(await self._own(user_id, event_id))

    async def rsvp(self, user_id: str, event_id: int, data: RsvpRequest) -> EventDetail:
        friends = await self._friends(user_id)
        event = await self._events.get_visible(event_id, user_id, friends)
        if event is None:
            raise NotFoundError(EVENT_NOT_FOUND)
        await self._ensure_profile(user_id)
        row = await self._events.attendee(event_id, user_id)
        if data.status == "none":
            if row is not None and event.host_id != user_id:
                await self._events.remove_attendee(row)
        else:
            if event.host_id == user_id and data.status != "going":
                raise BadRequestError("Хост завжди йде на свій івент")
            if data.status == "going" and (row is None or row.status != "going") and event.capacity:
                going = (await self._events.counts([event_id])).get(event_id, {}).get("going", 0)
                if going >= event.capacity:
                    raise ConflictError("Місць більше немає", code="event_full")
            if row is None:
                row = EventAttendee(event_id=event_id, user_id=user_id, status=data.status)
            else:
                row.status = data.status
            try:
                await self._events.save_attendee(row)
            except IntegrityError as e:  # два RSVP одночасно
                raise ConflictError("Спробуй ще раз") from e
            self._activity.track(Activity.EVENT_RSVP, user_id, {"status": data.status})
            await self._activity.commit()
        return await self._detail(event, user_id, friends)

    async def invite(self, user_id: str, event_id: int, data: InviteRequest) -> InviteResponse:
        friends = await self._friends(user_id)
        event = await self._events.get_visible(event_id, user_id, friends)
        if event is None:
            raise NotFoundError(EVENT_NOT_FOUND)
        if not await self._can_invite(event, user_id):
            raise ForbiddenError("Запрошувати можуть хост і ті, хто йде")
        invited, skipped = 0, []
        for handle in dict.fromkeys(data.handles):
            target = await self._profiles.by_handle(handle)
            if target is None or target.user_id not in friends:
                skipped.append(handle)
                continue
            row = await self._events.attendee(event_id, target.user_id)
            if row is not None and row.status != "declined":
                skipped.append(handle)
                continue
            if row is None:
                row = EventAttendee(event_id=event_id, user_id=target.user_id)
            row.status, row.invited_by = "invited", user_id
            await self._events.save_attendee(row)
            invited += 1
        if invited:
            self._activity.track(Activity.EVENT_INVITES_SENT, user_id, {"count": invited})
            await self._activity.commit()
        return InviteResponse(invited=invited, skipped=skipped)

    # ---------- Співорганізатори ----------
    async def add_cohost(self, user_id: str, event_id: int, handle: str) -> EventDetail:
        event = await self._own(user_id, event_id)
        target = await self._profiles.by_handle(handle)
        if target is None:
            raise NotFoundError("Користувача не знайдено")
        if target.user_id == event.host_id:
            raise BadRequestError("Це вже головний хост")
        if await self._events.cohost(event_id, target.user_id) is None:
            await self._events.save_cohost(EventCohost(event_id=event_id, user_id=target.user_id))
        # Співорганізатор, як і хост, автоматично «йде».
        row = await self._events.attendee(event_id, target.user_id)
        if row is None:
            row = EventAttendee(event_id=event_id, user_id=target.user_id)
        if row.status != "going":
            row.status = "going"
            await self._events.save_attendee(row)
        return await self._detail(event, user_id, await self._friends(user_id))

    async def remove_cohost(self, user_id: str, event_id: int, handle: str) -> EventDetail:
        event = await self._own(user_id, event_id)
        target = await self._profiles.by_handle(handle)
        row = await self._events.cohost(event_id, target.user_id) if target else None
        if row is not None:
            await self._events.remove_cohost(row)
        return await self._detail(event, user_id, await self._friends(user_id))

    # ---------- Анонси ----------
    async def announcements(self, viewer_id: str | None, event_id: int) -> AnnouncementListResponse:
        event = await self._visible(viewer_id, event_id)
        rows = await self._events.announcements(event.id)
        return AnnouncementListResponse(items=await self._announcement_items(rows, event, viewer_id))

    async def announce(self, user_id: str, event_id: int, data: AnnouncementCreate) -> AnnouncementOut:
        event = await self._visible(user_id, event_id)
        if not await self._is_organizer(event, user_id):
            raise ForbiddenError("Анонси публікують лише організатори")
        await self._ensure_profile(user_id)
        row = await self._events.save_announcement(
            EventAnnouncement(event_id=event.id, author_id=user_id, title=data.title, body=data.body)
        )
        return (await self._announcement_items([row], event, user_id))[0]

    async def delete_announcement(self, user_id: str, event_id: int, announcement_id: int) -> None:
        event = await self._visible(user_id, event_id)
        row = await self._events.announcement(event.id, announcement_id)
        if row is None:
            raise NotFoundError("Анонс не знайдено")
        if user_id not in (row.author_id, event.host_id):
            raise ForbiddenError("Видалити анонс може автор або хост")
        await self._events.delete_announcement(row)

    async def _announcement_items(
        self, rows: Sequence[EventAnnouncement], event: Event, viewer_id: str | None
    ) -> list[AnnouncementOut]:
        profiles = await self._profiles.many({r.author_id for r in rows})
        return [
            AnnouncementOut(
                id=r.id,
                author=_profile(profiles.get(r.author_id)),
                title=r.title,
                body=r.body,
                created_at=iso(r.created_at),
                can_delete=viewer_id is not None and viewer_id in (r.author_id, event.host_id),
            )
            for r in rows
        ]

    # ---------- Допоміжне ----------
    async def _visible(self, viewer_id: str | None, event_id: int) -> Event:
        event = await self._events.get_visible(event_id, viewer_id, await self._friends(viewer_id))
        if event is None:
            raise NotFoundError(EVENT_NOT_FOUND)
        return event

    async def _is_organizer(self, event: Event, user_id: str) -> bool:
        return event.host_id == user_id or await self._events.cohost(event.id, user_id) is not None

    async def _ensure_profile(self, user_id: str) -> None:
        await self._profiles.ensure(user_id)

    async def _own(self, user_id: str, event_id: int) -> Event:
        event = await self._events.get(event_id)
        if event is None:
            raise NotFoundError(EVENT_NOT_FOUND)
        if event.host_id != user_id:
            visible = await self._events.get_visible(event_id, user_id, await self._friends(user_id))
            if visible is None:
                raise NotFoundError(EVENT_NOT_FOUND)
            raise ForbiddenError("Редагувати івент може лише хост")
        return event

    async def _can_invite(self, event: Event, user_id: str) -> bool:
        if event.host_id == user_id:
            return True
        row = await self._events.attendee(event.id, user_id)
        return row is not None and row.status == "going"

    async def _summaries(
        self, rows: Sequence[Event], viewer_id: str | None, friends: frozenset[str]
    ) -> list[EventSummary]:
        ids = [e.id for e in rows]
        counts = await self._events.counts(ids)
        mine = await self._events.statuses(viewer_id, ids) if viewer_id else {}
        friends_going = await self._events.going_among(ids, friends)
        people = {e.host_id for e in rows} | {u for us in friends_going.values() for u in us[:FRIENDS_PREVIEW]}
        profiles = await self._profiles.many(people)
        return [
            self._summary(
                e,
                counts=counts.get(e.id, {}),
                mine=mine.get(e.id),
                viewer_id=viewer_id,
                friends_going=friends_going.get(e.id, []),
                profiles=profiles,
            )
            for e in rows
        ]

    @staticmethod
    def _summary(
        e: Event,
        *,
        counts: dict[str, int],
        mine: EventAttendee | None,
        viewer_id: str | None,
        friends_going: list[str],
        profiles: dict[str, Profile],
    ) -> EventSummary:
        return EventSummary(
            id=e.id,
            title=e.title,
            category=e.category,  # type: ignore[arg-type]
            starts_at=iso(e.starts_at),
            ends_at=iso(e.ends_at) if e.ends_at else None,
            city=e.city,
            venue=e.venue,
            address=e.address,
            lat=e.lat,
            lng=e.lng,
            capacity=e.capacity,
            entry_fee=e.entry_fee,
            visibility=e.visibility,  # type: ignore[arg-type]
            cover=e.cover,  # type: ignore[arg-type]
            host=_profile(profiles.get(e.host_id)),
            going_count=counts.get("going", 0),
            interested_count=counts.get("interested", 0),
            my_status=mine.status if mine else None,  # type: ignore[arg-type]
            is_host=viewer_id is not None and e.host_id == viewer_id,
            friends_going=[_profile(profiles.get(u)) for u in friends_going[:FRIENDS_PREVIEW] if u in profiles],
        )

    async def _detail(self, event: Event, viewer_id: str | None, friends: frozenset[str]) -> EventDetail:
        summary = (await self._summaries([event], viewer_id, friends))[0]
        going_ids = await self._events.going(event.id)
        mine = await self._events.attendee(event.id, viewer_id) if viewer_id else None
        cohost_ids = await self._events.cohosts(event.id)
        news = await self._events.announcements(event.id, ANNOUNCEMENTS_PREVIEW)
        profiles = await self._profiles.many(
            [*going_ids, *cohost_ids, event.host_id, *([mine.invited_by] if mine and mine.invited_by else [])]
        )
        hosts = [_profile(profiles.get(event.host_id))]
        hosts += [_profile(profiles[u]) for u in cohost_ids if u in profiles]
        return EventDetail(
            **summary.model_dump(),
            description=event.description,
            going=[_profile(profiles[u]) for u in going_ids if u in profiles],
            invited_by=_profile(profiles[mine.invited_by]) if mine and mine.invited_by in profiles else None,
            can_invite=viewer_id is not None and await self._can_invite(event, viewer_id),
            hosts=hosts,
            can_announce=viewer_id is not None and (event.host_id == viewer_id or viewer_id in cohost_ids),
            announcements=await self._announcement_items(news, event, viewer_id),
            announcements_count=len(news)
            if len(news) < ANNOUNCEMENTS_PREVIEW
            else await self._events.announcements_count(event.id),
        )
