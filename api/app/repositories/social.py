"""Профілі, друзі, вішліст і теги карток."""

import secrets
from collections.abc import Iterable, Sequence
from datetime import UTC, datetime

from sqlalchemy import delete, func, or_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import ConflictError
from app.db.models import CardMark, Friendship, Profile, SavedSet


class ProfileRepository:
    def __init__(self, session: AsyncSession) -> None:
        self._session = session

    async def get(self, user_id: str) -> Profile | None:
        return await self._session.get(Profile, user_id)

    async def by_handle(self, handle: str) -> Profile | None:
        profile: Profile | None = await self._session.scalar(select(Profile).where(Profile.handle == handle.lower()))
        return profile

    async def many(self, user_ids: Iterable[str]) -> dict[str, Profile]:
        ids = list(set(user_ids))
        if not ids:
            return {}
        rows = await self._session.scalars(select(Profile).where(Profile.user_id.in_(ids)))
        return {p.user_id: p for p in rows}

    async def handle_taken(self, handle: str, except_user: str | None = None) -> bool:
        stmt = select(Profile.user_id).where(Profile.handle == handle.lower())
        found = await self._session.scalar(stmt)
        return found is not None and found != except_user

    async def save(self, profile: Profile) -> Profile:
        """Створює або оновлює профіль. Нік зайнятий паралельним запитом → IntegrityError нагору."""
        self._session.add(profile)
        try:
            await self._session.commit()
        except IntegrityError:
            await self._session.rollback()
            raise
        await self._session.refresh(profile)
        return profile

    async def ensure(self, user_id: str) -> Profile:
        """Профіль створюється при першому використанні соцфункцій: нік collector123456 і ім'я «Collector 123456».

        Ім'я з тими самими цифрами, що й нік: з однаковим «Collector» людей у чатах і друзях не розрізнити,
        а частину email в ім'я не беремо — профіль публічний."""
        existing = await self.get(user_id)
        if existing is not None:
            return existing
        for _ in range(5):
            number = secrets.randbelow(900_000) + 100_000
            handle = f"collector{number}"
            if await self.handle_taken(handle):
                continue
            try:
                return await self.save(Profile(user_id=user_id, handle=handle, display_name=f"Collector {number}"))
            except IntegrityError:
                existing = await self.get(user_id)  # паралельний запит уже створив профіль
                if existing is not None:
                    return existing
        raise ConflictError("Не вдалося створити профіль, спробуй ще раз")

    async def search(self, query: str, exclude_user: str, limit: int = 20) -> Sequence[Profile]:
        q = query.strip().lower().lstrip("@")
        like = f"%{q}%"
        stmt = (
            select(Profile)
            .where(
                Profile.user_id != exclude_user,
                or_(Profile.handle.like(f"{q}%"), func.lower(Profile.display_name).like(like)),
            )
            .order_by(Profile.handle)
            .limit(limit)
        )
        return (await self._session.scalars(stmt)).all()


class FriendshipRepository:
    def __init__(self, session: AsyncSession) -> None:
        self._session = session

    async def between(self, a: str, b: str) -> Friendship | None:
        stmt = select(Friendship).where(
            or_(
                (Friendship.requester_id == a) & (Friendship.addressee_id == b),
                (Friendship.requester_id == b) & (Friendship.addressee_id == a),
            )
        )
        row: Friendship | None = await self._session.scalar(stmt)
        return row

    async def get(self, request_id: int) -> Friendship | None:
        return await self._session.get(Friendship, request_id)

    async def for_user(self, user_id: str) -> Sequence[Friendship]:
        stmt = (
            select(Friendship)
            .where(or_(Friendship.requester_id == user_id, Friendship.addressee_id == user_id))
            .order_by(Friendship.created_at.desc(), Friendship.id.desc())
        )
        return (await self._session.scalars(stmt)).all()

    async def friend_ids(self, user_id: str) -> set[str]:
        stmt = select(Friendship.requester_id, Friendship.addressee_id).where(
            Friendship.status == "accepted",
            or_(Friendship.requester_id == user_id, Friendship.addressee_id == user_id),
        )
        rows = (await self._session.execute(stmt)).all()
        return {b if a == user_id else a for a, b in rows}

    async def add(self, requester_id: str, addressee_id: str) -> Friendship:
        row = Friendship(requester_id=requester_id, addressee_id=addressee_id, status="pending")
        self._session.add(row)
        await self._session.commit()
        await self._session.refresh(row)
        return row

    async def accept(self, row: Friendship) -> Friendship:
        row.status = "accepted"
        row.responded_at = datetime.now(UTC)
        await self._session.commit()
        return row

    async def remove(self, row: Friendship) -> None:
        await self._session.delete(row)
        await self._session.commit()


class CardMarkRepository:
    def __init__(self, session: AsyncSession) -> None:
        self._session = session

    async def list_for_user(self, user_id: str, *, tagged_only: bool = False) -> Sequence[CardMark]:
        stmt = (
            select(CardMark).where(CardMark.user_id == user_id).order_by(CardMark.updated_at.desc(), CardMark.id.desc())
        )
        rows = (await self._session.scalars(stmt)).all()
        return [r for r in rows if r.tags] if tagged_only else rows

    async def get(self, user_id: str, card_id: str) -> CardMark | None:
        mark: CardMark | None = await self._session.scalar(
            select(CardMark).where(CardMark.user_id == user_id, CardMark.card_id == card_id)
        )
        return mark

    async def save(self, mark: CardMark) -> CardMark:
        self._session.add(mark)
        await self._session.commit()
        await self._session.refresh(mark)
        return mark

    async def remove(self, user_id: str, card_id: str) -> None:
        await self._session.execute(delete(CardMark).where(CardMark.user_id == user_id, CardMark.card_id == card_id))
        await self._session.commit()

    async def move_all(self, from_user_id: str, to_user_id: str) -> int:
        """Вішліст і теги з пристрою → в акаунт. Якщо картка вже є в акаунті — об'єднуємо."""
        source = await self.list_for_user(from_user_id)
        existing = {m.card_id: m for m in await self.list_for_user(to_user_id)}
        for mark in source:
            target = existing.get(mark.card_id)
            if target is None:
                mark.user_id = to_user_id
            else:
                target.saved = target.saved or mark.saved
                target.tags = list(dict.fromkeys([*target.tags, *mark.tags]))
                await self._session.delete(mark)
        await self._session.commit()
        return len(source)


class SavedSetRepository:
    def __init__(self, session: AsyncSession) -> None:
        self._session = session

    async def list_for_user(self, user_id: str) -> Sequence[SavedSet]:
        stmt = (
            select(SavedSet).where(SavedSet.user_id == user_id).order_by(SavedSet.created_at.desc(), SavedSet.id.desc())
        )
        return (await self._session.scalars(stmt)).all()

    async def get(self, user_id: str, lang: str, set_id: str, category: str = "pokemon") -> SavedSet | None:
        row: SavedSet | None = await self._session.scalar(
            select(SavedSet).where(
                SavedSet.user_id == user_id,
                SavedSet.category == category,
                SavedSet.lang == lang,
                SavedSet.set_id == set_id,
            )
        )
        return row

    async def save(self, row: SavedSet) -> SavedSet:
        self._session.add(row)
        await self._session.commit()
        await self._session.refresh(row)
        return row

    async def remove(self, user_id: str, lang: str, set_id: str, category: str = "pokemon") -> None:
        await self._session.execute(
            delete(SavedSet).where(
                SavedSet.user_id == user_id,
                SavedSet.category == category,
                SavedSet.lang == lang,
                SavedSet.set_id == set_id,
            )
        )
        await self._session.commit()

    async def move_all(self, from_user_id: str, to_user_id: str) -> int:
        """Збережені сети з пристрою → в акаунт. Якщо сет уже збережено в акаунті — дубль прибираємо."""
        source = await self.list_for_user(from_user_id)
        existing = {(r.category, r.lang, r.set_id) for r in await self.list_for_user(to_user_id)}
        for row in source:
            if (row.category, row.lang, row.set_id) in existing:
                await self._session.delete(row)
            else:
                row.user_id = to_user_id
        await self._session.commit()
        return len(source)
