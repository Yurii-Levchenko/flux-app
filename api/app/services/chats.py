"""Чати між колекціонерами: особисті й групові, непрочитані, історія сторінками.

Писати можна будь-кому з профілем (знайти людину — пошук за ніком), не лише друзям: так домовляються про обмін
після івенту. Нові повідомлення застосунок забирає опитуванням (after_id) — без WebSocket на безкоштовному Render."""

import asyncio
import secrets

from sqlalchemy.exc import IntegrityError

from app.core.errors import BadRequestError, ForbiddenError, NotFoundError, UnsupportedMediaError
from app.core.time import iso
from app.db.models import Chat, ChatMember, ChatMessage, Profile
from app.repositories.chats import ChatRepository
from app.repositories.social import ProfileRepository
from app.schemas.chats import (
    MAX_MEMBERS,
    ChatCreate,
    ChatListResponse,
    ChatOut,
    ChatUpdate,
    MembersAdd,
    MessageCreate,
    MessageOut,
    MessagePage,
)
from app.schemas.social import ProfileOut
from app.services.activity import ActivityTracker, Event, NullTracker
from app.services.images import BadImageError, square_avatar
from app.services.social import PROFILE_NOT_FOUND, profile_out

CHAT_NOT_FOUND = "Чат не знайдено"
NOT_A_GROUP = "Це особистий чат, не група"
PAGE = 50


def direct_key(a: str, b: str) -> str:
    return "|".join(sorted((a, b)))


class ChatService:
    def __init__(
        self, chats: ChatRepository, profiles: ProfileRepository, activity: ActivityTracker | None = None
    ) -> None:
        self._chats = chats
        self._profiles = profiles
        self._activity = activity or NullTracker()

    # ---------- Список і створення ----------
    async def my_chats(self, user_id: str) -> ChatListResponse:
        rows = await self._chats.for_user(user_id)
        ids = [c.id for c, _ in rows]
        members = await self._chats.member_ids(ids)
        last = await self._chats.last_messages(ids)
        unread = await self._chats.unread_counts(user_id)
        people = await self._profiles.many(
            {uid for uids in members.values() for uid in uids} | {m.sender_id for m in last.values()}
        )
        items = [
            self._out(
                user_id,
                chat,
                member_ids=members[chat.id],
                people=people,
                last=last.get(chat.id),
                unread=unread.get(chat.id, 0),
            )
            for chat, _ in rows
        ]
        return ChatListResponse(items=items, unread_total=sum(i.unread for i in items))

    async def unread(self, user_id: str) -> int:
        return sum((await self._chats.unread_counts(user_id)).values())

    async def create(self, user_id: str, data: ChatCreate) -> ChatOut:
        await self._profiles.ensure(user_id)
        others: list[Profile] = []
        for handle in data.handles:
            p = await self._profiles.by_handle(handle)
            if p is None:
                raise NotFoundError(f"{PROFILE_NOT_FOUND}: @{handle}")
            if p.user_id != user_id:
                others.append(p)
        if not others:
            raise BadRequestError("Додай когось, крім себе")

        if len(others) == 1 and data.title is None:
            key = direct_key(user_id, others[0].user_id)
            chat = await self._chats.by_direct_key(key)
            if chat is None:
                try:
                    chat = await self._chats.create(
                        Chat(direct_key=key, created_by=user_id), [user_id, others[0].user_id]
                    )
                except IntegrityError:  # паралельний запит уже створив цей чат
                    chat = await self._chats.by_direct_key(key)
                    if chat is None:  # pragma: no cover — дубль ключа без рядка неможливий
                        raise
                else:
                    self._activity.track(Event.CHAT_CREATED, user_id, {"group": False})
                    await self._activity.commit()
        else:
            title = data.title or ", ".join(p.display_name for p in others[:3])
            chat = await self._chats.create(
                Chat(is_group=True, title=title[:80], created_by=user_id), [user_id, *(p.user_id for p in others)]
            )
            self._activity.track(Event.CHAT_CREATED, user_id, {"group": True, "members": len(others) + 1})
            await self._activity.commit()
        return await self.get(user_id, chat.id)

    async def get(self, user_id: str, chat_id: int) -> ChatOut:
        chat, _ = await self._membership(user_id, chat_id)
        members = (await self._chats.member_ids([chat.id]))[chat.id]
        last = (await self._chats.last_messages([chat.id])).get(chat.id)
        people = await self._profiles.many([*members, *([last.sender_id] if last else [])])
        unread = (await self._chats.unread_counts(user_id)).get(chat.id, 0)
        return self._out(user_id, chat, member_ids=members, people=people, last=last, unread=unread)

    async def leave(self, user_id: str, chat_id: int) -> None:
        chat, member = await self._membership(user_id, chat_id)
        if not chat.is_group:
            raise BadRequestError("З особистого чату вийти не можна")
        await self._chats.remove_member(member)

    # ---------- Керування групою ----------
    # Перейменувати й додати людей може будь-хто з учасників, прибрати — лише адмін (як у Telegram за замовчуванням).
    async def rename(self, user_id: str, chat_id: int, data: ChatUpdate) -> ChatOut:
        chat, _ = await self._group(user_id, chat_id)
        await self._chats.rename(chat, data.title)
        return await self.get(user_id, chat_id)

    async def add_members(self, user_id: str, chat_id: int, data: MembersAdd) -> ChatOut:
        chat, _ = await self._group(user_id, chat_id)
        current = set((await self._chats.member_ids([chat.id]))[chat.id])
        new: list[str] = []
        for handle in data.handles:
            p = await self._profiles.by_handle(handle)
            if p is None:
                raise NotFoundError(f"{PROFILE_NOT_FOUND}: @{handle}")
            if p.user_id not in current and p.user_id not in new:
                new.append(p.user_id)
        if len(current) + len(new) > MAX_MEMBERS:
            raise BadRequestError(f"У групі може бути до {MAX_MEMBERS} людей")
        if new:
            await self._chats.add_members(chat.id, new)
        return await self.get(user_id, chat_id)

    async def set_avatar(self, user_id: str, chat_id: int, image: bytes) -> ChatOut:
        chat, _ = await self._group(user_id, chat_id)
        try:
            # Pillow блокує — у пулі потоків, щоб не тримати event loop.
            data = await asyncio.to_thread(square_avatar, image)
        except BadImageError as e:
            raise UnsupportedMediaError(str(e)) from e
        await self._chats.set_avatar(chat, secrets.token_urlsafe(16), data)
        return await self.get(user_id, chat_id)

    async def remove_avatar(self, user_id: str, chat_id: int) -> ChatOut:
        chat, _ = await self._group(user_id, chat_id)
        await self._chats.set_avatar(chat, None, None)
        return await self.get(user_id, chat_id)

    async def avatar(self, token: str) -> bytes:
        data = await self._chats.avatar(token)
        if data is None:
            raise NotFoundError("Фото не знайдено")
        return data

    async def remove_member(self, user_id: str, chat_id: int, handle: str) -> ChatOut:
        chat, _ = await self._group(user_id, chat_id)
        members = (await self._chats.member_ids([chat.id]))[chat.id]
        if _admin_id(chat, members) != user_id:
            raise ForbiddenError("Прибирати учасників може лише адмін групи")
        p = await self._profiles.by_handle(handle)
        if p is not None and p.user_id == user_id:
            raise BadRequestError("Щоб вийти з групи, скористайся «Вийти»")
        member = await self._chats.member(chat.id, p.user_id) if p else None
        if member is None:
            raise NotFoundError("Такої людини в групі немає")
        await self._chats.remove_member(member)
        return await self.get(user_id, chat_id)

    # ---------- Повідомлення ----------
    async def messages(
        self,
        user_id: str,
        chat_id: int,
        *,
        before_id: int | None = None,
        after_id: int | None = None,
        limit: int = PAGE,
    ) -> MessagePage:
        await self._membership(user_id, chat_id)
        rows, has_more = await self._chats.messages(chat_id, before_id=before_id, after_id=after_id, limit=limit)
        people = await self._profiles.many({m.sender_id for m in rows})
        return MessagePage(items=[self._message(user_id, m, people) for m in rows], has_more=has_more)

    async def send(self, user_id: str, chat_id: int, data: MessageCreate) -> MessageOut:
        chat, member = await self._membership(user_id, chat_id)
        message = await self._chats.add_message(
            ChatMessage(chat_id=chat.id, sender_id=user_id, body=data.body), chat, member
        )
        self._activity.track(Event.MESSAGE_SENT, user_id, {"group": chat.is_group})
        await self._activity.commit()
        return self._message(user_id, message, await self._profiles.many([user_id]))

    async def read(self, user_id: str, chat_id: int) -> None:
        _, member = await self._membership(user_id, chat_id)
        await self._chats.mark_read(member, await self._chats.max_message_id(chat_id))

    # ---------- Допоміжне ----------
    async def _membership(self, user_id: str, chat_id: int) -> tuple[Chat, ChatMember]:
        # Чужий чат — 404, а не 403: не підказуємо, що такий ID існує.
        member = await self._chats.member(chat_id, user_id)
        chat = await self._chats.get(chat_id) if member else None
        if chat is None or member is None:
            raise NotFoundError(CHAT_NOT_FOUND)
        return chat, member

    async def _group(self, user_id: str, chat_id: int) -> tuple[Chat, ChatMember]:
        chat, member = await self._membership(user_id, chat_id)
        if not chat.is_group:
            raise BadRequestError(NOT_A_GROUP)
        return chat, member

    @staticmethod
    def _message(user_id: str, m: ChatMessage, people: dict[str, Profile]) -> MessageOut:
        sender = people.get(m.sender_id)
        return MessageOut(
            id=m.id,
            sender=profile_out(sender) if sender else _deleted(),
            body=m.body,
            created_at=iso(m.created_at),
            mine=m.sender_id == user_id,
        )

    def _out(
        self,
        user_id: str,
        chat: Chat,
        *,
        member_ids: list[str],
        people: dict[str, Profile],
        last: ChatMessage | None,
        unread: int,
    ) -> ChatOut:
        others = [profile_out(people[uid]) for uid in member_ids if uid != user_id and uid in people]
        if chat.is_group:
            title = chat.title or ", ".join(p.display_name for p in others[:3])
        else:
            title = others[0].display_name if others else _deleted().display_name
        admin_id = _admin_id(chat, member_ids) if chat.is_group else None
        admin = people.get(admin_id) if admin_id else None
        return ChatOut(
            id=chat.id,
            is_group=chat.is_group,
            title=title,
            members=others,
            admin=admin.handle if admin else None,
            can_manage=admin_id == user_id,
            avatar_url=f"/chat-avatars/{chat.avatar_token}.jpg" if chat.is_group and chat.avatar_token else None,
            last_message=self._message(user_id, last, people) if last else None,
            unread=unread,
            updated_at=iso(chat.last_message_at or chat.created_at),
        )


def _admin_id(chat: Chat, member_ids: list[str]) -> str | None:
    """Адмін групи — хто створив; якщо він вийшов або видалив акаунт — найдавніший учасник."""
    if chat.created_by in member_ids:
        return chat.created_by
    return member_ids[0] if member_ids else None


def _deleted() -> ProfileOut:
    """Учасник без профілю (акаунт видалено, а рядок ще не прибрано каскадом)."""
    return ProfileOut(handle="deleted", display_name="Колекціонер")
