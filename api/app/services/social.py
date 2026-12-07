"""Профіль, друзі, пошук людей, вішліст і теги карток, збережені сети."""

from sqlalchemy.exc import IntegrityError

from app.core.errors import BadRequestError, ConflictError, NotFoundError
from app.core.time import iso
from app.db.models import CardMark, Friendship, Profile, SavedSet
from app.repositories.social import CardMarkRepository, FriendshipRepository, ProfileRepository, SavedSetRepository
from app.schemas.catalog import DEFAULT_CATEGORY
from app.schemas.social import (
    CardMarkOut,
    CardMarksResponse,
    CardMarkUpdate,
    FriendRequestOut,
    FriendsResponse,
    ProfileOut,
    ProfileUpdate,
    PublicProfile,
    Relation,
    SavedSetOut,
    SavedSetsResponse,
    SavedSetUpdate,
    UserOut,
)
from app.services.activity import ActivityTracker, Event, NullTracker
from app.services.events import EventService
from app.services.ports import PriceProvider

PROFILE_NOT_FOUND = "Користувача не знайдено"
REQUEST_NOT_FOUND = "Запит не знайдено"
HANDLE_TAKEN = "Цей нік уже зайнятий"
MIN_QUERY = 2


def profile_out(p: Profile) -> ProfileOut:
    return ProfileOut(handle=p.handle, display_name=p.display_name, city=p.city, bio=p.bio)


def saved_set_out(r: SavedSet) -> SavedSetOut:
    return SavedSetOut(
        set_id=r.set_id,
        category=r.category,  # type: ignore[arg-type]
        lang=r.lang,  # type: ignore[arg-type]
        name=r.name,
        logo=r.logo,
        saved_at=iso(r.created_at),
    )


def mark_out(m: CardMark) -> CardMarkOut:
    return CardMarkOut(
        card_id=m.card_id,
        category=m.category,  # type: ignore[arg-type]
        name=m.name,
        set_name=m.set_name,
        image=m.image,
        saved=m.saved,
        tags=list(m.tags or []),  # type: ignore[arg-type]
        updated_at=iso(m.updated_at),
    )


class SocialService:
    def __init__(
        self,
        profiles: ProfileRepository,
        friendships: FriendshipRepository,
        marks: CardMarkRepository,
        events: EventService,
        activity: ActivityTracker | None = None,
        *,
        saved_sets: SavedSetRepository | None = None,
    ) -> None:
        self._saved_sets = saved_sets
        self._profiles = profiles
        self._friendships = friendships
        self._marks = marks
        self._events = events
        self._activity = activity or NullTracker()

    # ---------- Профіль ----------
    async def ensure_profile(self, user_id: str) -> Profile:
        return await self._profiles.ensure(user_id)

    async def my_profile(self, user_id: str) -> ProfileOut:
        return profile_out(await self.ensure_profile(user_id))

    async def update_profile(self, user_id: str, data: ProfileUpdate) -> ProfileOut:
        profile = await self.ensure_profile(user_id)
        if await self._profiles.handle_taken(data.handle, except_user=user_id):
            raise ConflictError(HANDLE_TAKEN, code="handle_taken")
        profile.handle = data.handle
        profile.display_name = data.display_name
        profile.city = data.city
        profile.bio = data.bio
        try:
            return profile_out(await self._profiles.save(profile))
        except IntegrityError as e:
            raise ConflictError(HANDLE_TAKEN, code="handle_taken") from e

    # ---------- Люди ----------
    async def _relations(self, user_id: str) -> dict[str, tuple[Relation, int | None]]:
        out: dict[str, tuple[Relation, int | None]] = {}
        for f in await self._friendships.for_user(user_id):
            other = f.addressee_id if f.requester_id == user_id else f.requester_id
            if f.status == "accepted":
                out[other] = ("friend", None)
            else:
                out[other] = ("outgoing" if f.requester_id == user_id else "incoming", f.id)
        return out

    async def search_users(self, user_id: str, query: str) -> list[UserOut]:
        if len(query.strip().lstrip("@")) < MIN_QUERY:
            return []
        relations = await self._relations(user_id)
        found = await self._profiles.search(query, exclude_user=user_id)
        return [
            UserOut(
                **profile_out(p).model_dump(),
                relation=relations.get(p.user_id, ("none", None))[0],
                request_id=relations.get(p.user_id, ("none", None))[1],
            )
            for p in found
        ]

    async def public_profile(self, viewer_id: str | None, handle: str) -> PublicProfile:
        profile = await self._profiles.by_handle(handle)
        if profile is None:
            raise NotFoundError(PROFILE_NOT_FOUND)
        relation: Relation = "none"
        request_id: int | None = None
        if viewer_id == profile.user_id:
            relation = "self"
        elif viewer_id is not None:
            relation, request_id = (await self._relations(viewer_id)).get(profile.user_id, ("none", None))
        friends = await self._friendships.friend_ids(profile.user_id)
        tagged = await self._marks.list_for_user(profile.user_id, tagged_only=True)
        hosting = await self._events.hosted_by(viewer_id, profile.user_id)
        return PublicProfile(
            **profile_out(profile).model_dump(),
            relation=relation,
            request_id=request_id,
            friends_count=len(friends),
            tagged_cards=[mark_out(m) for m in tagged],
            hosting=hosting,
        )

    # ---------- Друзі ----------
    async def friends(self, user_id: str) -> FriendsResponse:
        rows = await self._friendships.for_user(user_id)
        others = {r.addressee_id if r.requester_id == user_id else r.requester_id for r in rows}
        profiles = await self._profiles.many(others)
        friends: list[ProfileOut] = []
        incoming: list[FriendRequestOut] = []
        outgoing: list[FriendRequestOut] = []
        for r in rows:
            other = r.addressee_id if r.requester_id == user_id else r.requester_id
            p = profiles.get(other)
            if p is None:
                continue
            if r.status == "accepted":
                friends.append(profile_out(p))
            else:
                req = FriendRequestOut(id=r.id, user=profile_out(p), created_at=iso(r.created_at))
                (outgoing if r.requester_id == user_id else incoming).append(req)
        friends.sort(key=lambda p: p.display_name.lower())
        return FriendsResponse(friends=friends, incoming=incoming, outgoing=outgoing)

    async def request_friend(self, user_id: str, handle: str) -> UserOut:
        await self.ensure_profile(user_id)
        target = await self._profiles.by_handle(handle)
        if target is None:
            raise NotFoundError(PROFILE_NOT_FOUND)
        if target.user_id == user_id:
            raise BadRequestError("Не можна додати в друзі себе")
        existing = await self._friendships.between(user_id, target.user_id)
        if existing is None:
            row = await self._friendships.add(user_id, target.user_id)
            self._activity.track(Event.FRIEND_REQUESTED, user_id)
            await self._activity.commit()
            return UserOut(**profile_out(target).model_dump(), relation="outgoing", request_id=row.id)
        if existing.status == "accepted":
            return UserOut(**profile_out(target).model_dump(), relation="friend")
        if existing.requester_id == target.user_id:
            # Зустрічний запит: людина вже запросила нас — просто приймаємо.
            await self._friendships.accept(existing)
            return UserOut(**profile_out(target).model_dump(), relation="friend")
        return UserOut(**profile_out(target).model_dump(), relation="outgoing", request_id=existing.id)

    async def _request_for(self, user_id: str, request_id: int) -> Friendship:
        row = await self._friendships.get(request_id)
        if row is None or row.status != "pending" or user_id not in (row.requester_id, row.addressee_id):
            raise NotFoundError(REQUEST_NOT_FOUND)
        return row

    async def accept_request(self, user_id: str, request_id: int) -> ProfileOut:
        row = await self._request_for(user_id, request_id)
        if row.addressee_id != user_id:
            raise NotFoundError(REQUEST_NOT_FOUND)
        await self._friendships.accept(row)
        self._activity.track(Event.FRIEND_ACCEPTED, user_id)
        await self._activity.commit()
        requester = await self._profiles.get(row.requester_id)
        if requester is None:
            raise NotFoundError(PROFILE_NOT_FOUND)
        return profile_out(requester)

    async def drop_request(self, user_id: str, request_id: int) -> None:
        """Відхилити вхідний або скасувати свій запит."""
        await self._friendships.remove(await self._request_for(user_id, request_id))

    async def remove_friend(self, user_id: str, handle: str) -> None:
        target = await self._profiles.by_handle(handle)
        row = await self._friendships.between(user_id, target.user_id) if target else None
        if row is None or row.status != "accepted":
            raise NotFoundError("Цієї людини немає серед друзів")
        await self._friendships.remove(row)

    # ---------- Вішліст і теги ----------
    async def marks(self, user_id: str) -> CardMarksResponse:
        return CardMarksResponse(items=[mark_out(m) for m in await self._marks.list_for_user(user_id)])

    async def update_mark(
        self, user_id: str, card_id: str, data: CardMarkUpdate, prices: PriceProvider
    ) -> CardMarkOut | None:
        """Оновлює вішліст / теги. Повертає None, якщо картку прибрано звідусіль (рядок видалено)."""
        mark = await self._marks.get(user_id, card_id)
        if mark is None:
            category = data.category or DEFAULT_CATEGORY
            mark = CardMark(
                user_id=user_id,
                card_id=card_id,
                category=category,
                saved=False,
                tags=[],
                **await self._card_info(card_id, data, prices, category),
            )
        elif data.category is not None:
            mark.category = data.category
        if data.saved is not None:
            mark.saved = data.saved
        if data.tags is not None:
            mark.tags = list(data.tags)
        if not mark.saved and not mark.tags:
            if mark.id is not None:
                await self._marks.remove(user_id, card_id)
            return None
        self._activity.track(Event.CARD_MARKED, user_id, {"saved": mark.saved, "tags": len(mark.tags)})
        return mark_out(await self._marks.save(mark))

    async def remove_mark(self, user_id: str, card_id: str) -> None:
        await self._marks.remove(user_id, card_id)

    # ---------- Збережені сети ----------
    def _sets(self) -> SavedSetRepository:
        if self._saved_sets is None:
            raise RuntimeError("SavedSetRepository не підключено")
        return self._saved_sets

    async def saved_sets(self, user_id: str) -> SavedSetsResponse:
        return SavedSetsResponse(items=[saved_set_out(r) for r in await self._sets().list_for_user(user_id)])

    async def save_set(
        self, user_id: str, lang: str, set_id: str, data: SavedSetUpdate, category: str = "pokemon"
    ) -> SavedSetOut:
        """Зберегти сет (повторне збереження оновлює назву й лого, дату не чіпає)."""
        row = await self._sets().get(user_id, lang, set_id, category)
        if row is None:
            row = SavedSet(user_id=user_id, category=category, lang=lang, set_id=set_id, name=data.name, logo=data.logo)
            self._activity.track(Event.SET_SAVED, user_id, {"lang": lang, "category": category})
        else:
            row.name, row.logo = data.name, data.logo
        return saved_set_out(await self._sets().save(row))

    async def remove_set(self, user_id: str, lang: str, set_id: str, category: str = "pokemon") -> None:
        await self._sets().remove(user_id, lang, set_id, category)

    @staticmethod
    async def _card_info(
        card_id: str, data: CardMarkUpdate, prices: PriceProvider, category: str = DEFAULT_CATEGORY
    ) -> dict[str, str | None]:
        # Каталог цін тут — Pokémon (TCGdex); для інших ігор беремо назву й сет, які надіслав застосунок.
        if category != DEFAULT_CATEGORY:
            if not data.name:
                raise NotFoundError(f"Картку {card_id} не знайдено в каталозі")
            return {"name": data.name, "set_name": data.set_name, "image": data.image}
        try:
            price = await prices.get_price(card_id)
        except NotFoundError:
            if not data.name:
                raise NotFoundError(f"Картку {card_id} не знайдено в каталозі") from None
            return {"name": data.name, "set_name": data.set_name, "image": data.image}
        return {"name": price.name, "set_name": price.set_name, "image": price.image or data.image}
