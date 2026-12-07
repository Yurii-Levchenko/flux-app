"""Чати, учасники й повідомлення."""

from collections.abc import Iterable, Sequence

from sqlalchemy import delete, func, or_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.models import Chat, ChatAvatar, ChatMember, ChatMessage


class ChatRepository:
    def __init__(self, session: AsyncSession) -> None:
        self._session = session

    async def by_direct_key(self, key: str) -> Chat | None:
        chat: Chat | None = await self._session.scalar(select(Chat).where(Chat.direct_key == key))
        return chat

    async def create(self, chat: Chat, member_ids: Iterable[str]) -> Chat:
        """Створює чат з учасниками однією транзакцією. Паралельний дубль особистого чату → IntegrityError нагору."""
        self._session.add(chat)
        try:
            await self._session.flush()
            self._session.add_all(ChatMember(chat_id=chat.id, user_id=uid) for uid in dict.fromkeys(member_ids))
            await self._session.commit()
        except IntegrityError:
            await self._session.rollback()
            raise
        await self._session.refresh(chat)
        return chat

    async def get(self, chat_id: int) -> Chat | None:
        return await self._session.get(Chat, chat_id)

    async def member(self, chat_id: int, user_id: str) -> ChatMember | None:
        row: ChatMember | None = await self._session.scalar(
            select(ChatMember).where(ChatMember.chat_id == chat_id, ChatMember.user_id == user_id)
        )
        return row

    async def member_ids(self, chat_ids: Iterable[int]) -> dict[int, list[str]]:
        ids = list(set(chat_ids))
        out: dict[int, list[str]] = {i: [] for i in ids}
        if not ids:
            return out
        rows = await self._session.execute(
            select(ChatMember.chat_id, ChatMember.user_id).where(ChatMember.chat_id.in_(ids)).order_by(ChatMember.id)
        )
        for chat_id, user_id in rows:
            out[chat_id].append(user_id)
        return out

    async def for_user(self, user_id: str) -> Sequence[tuple[Chat, ChatMember]]:
        """Мої чати: новіші розмови першими. Порожній чат видно лише тому, хто його створив."""
        stmt = (
            select(Chat, ChatMember)
            .join(ChatMember, ChatMember.chat_id == Chat.id)
            .where(ChatMember.user_id == user_id, or_(Chat.last_message_at.is_not(None), Chat.created_by == user_id))
            .order_by(func.coalesce(Chat.last_message_at, Chat.created_at).desc(), Chat.id.desc())
        )
        return [(c, m) for c, m in (await self._session.execute(stmt)).all()]

    async def last_messages(self, chat_ids: Iterable[int]) -> dict[int, ChatMessage]:
        ids = list(set(chat_ids))
        if not ids:
            return {}
        last = select(func.max(ChatMessage.id)).where(ChatMessage.chat_id.in_(ids)).group_by(ChatMessage.chat_id)
        rows = await self._session.scalars(select(ChatMessage).where(ChatMessage.id.in_(last)))
        return {m.chat_id: m for m in rows}

    async def unread_counts(self, user_id: str) -> dict[int, int]:
        """Непрочитані повідомлення від інших у кожному моєму чаті."""
        stmt = (
            select(ChatMessage.chat_id, func.count(ChatMessage.id))
            .join(ChatMember, ChatMember.chat_id == ChatMessage.chat_id)
            .where(
                ChatMember.user_id == user_id,
                ChatMessage.id > ChatMember.last_read_id,
                ChatMessage.sender_id != user_id,
            )
            .group_by(ChatMessage.chat_id)
        )
        return {int(chat_id): int(n) for chat_id, n in (await self._session.execute(stmt)).tuples()}

    async def messages(
        self, chat_id: int, *, before_id: int | None = None, after_id: int | None = None, limit: int = 50
    ) -> tuple[list[ChatMessage], bool]:
        """Сторінка повідомлень від старіших до новіших і чи є ще старіші."""
        stmt = select(ChatMessage).where(ChatMessage.chat_id == chat_id)
        if before_id is not None:
            stmt = stmt.where(ChatMessage.id < before_id)
        if after_id is not None:
            stmt = stmt.where(ChatMessage.id > after_id)
        rows = list((await self._session.scalars(stmt.order_by(ChatMessage.id.desc()).limit(limit + 1))).all())
        has_more = len(rows) > limit
        return list(reversed(rows[:limit])), has_more

    async def add_message(self, message: ChatMessage, chat: Chat, sender: ChatMember) -> ChatMessage:
        self._session.add(message)
        await self._session.flush()
        chat.last_message_at = message.created_at
        sender.last_read_id = message.id  # своє повідомлення — прочитане
        await self._session.commit()
        await self._session.refresh(message)
        return message

    async def max_message_id(self, chat_id: int) -> int:
        found = await self._session.scalar(select(func.max(ChatMessage.id)).where(ChatMessage.chat_id == chat_id))
        return int(found or 0)

    async def mark_read(self, member: ChatMember, last_id: int) -> None:
        if last_id > member.last_read_id:
            member.last_read_id = last_id
            await self._session.commit()

    async def add_members(self, chat_id: int, user_ids: Iterable[str]) -> None:
        self._session.add_all(ChatMember(chat_id=chat_id, user_id=uid) for uid in dict.fromkeys(user_ids))
        await self._session.commit()

    async def rename(self, chat: Chat, title: str) -> None:
        chat.title = title
        await self._session.commit()

    async def set_avatar(self, chat: Chat, token: str | None, data: bytes | None) -> None:
        """Нове фото групи (або None — прибрати). Старе видаляємо: його адреса більше ніде не потрібна."""
        await self._session.execute(delete(ChatAvatar).where(ChatAvatar.chat_id == chat.id))
        if token and data:
            self._session.add(ChatAvatar(chat_id=chat.id, token=token, data=data))
        chat.avatar_token = token
        await self._session.commit()

    async def avatar(self, token: str) -> bytes | None:
        data: bytes | None = await self._session.scalar(select(ChatAvatar.data).where(ChatAvatar.token == token))
        return data

    async def remove_member(self, member: ChatMember) -> None:
        chat_id = member.chat_id
        await self._session.delete(member)
        await self._session.flush()
        left = await self._session.scalar(select(func.count(ChatMember.id)).where(ChatMember.chat_id == chat_id))
        if not left:
            await self._session.execute(delete(Chat).where(Chat.id == chat_id))
        await self._session.commit()
