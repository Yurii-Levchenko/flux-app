"""Продуктова аналітика з бекенду: хто і що робить (воронка, DAU, конверсія в портфель).

Подія додається в ту саму сесію БД, що й дія, тож фіксується в тій самій транзакції:
немає «скан є, а події нема» чи навпаки. Окремі події (вхід, експорт) фіксуються `commit()`.
"""

from enum import StrEnum
from typing import Protocol

from sqlalchemy.ext.asyncio import AsyncSession

from app.db.models import ActivityEvent
from app.observability import metrics


class Event(StrEnum):
    USER_SIGNED_UP = "user_signed_up"
    SCAN_COMPLETED = "scan_completed"
    SCAN_FAILED = "scan_failed"
    SCAN_LIMIT_REACHED = "scan_limit_reached"
    PORTFOLIO_ITEM_ADDED = "portfolio_item_added"
    PORTFOLIO_ITEM_REMOVED = "portfolio_item_removed"
    DATA_EXPORTED = "data_exported"
    ACCOUNT_DELETED = "account_deleted"
    CARD_MARKED = "card_marked"
    SET_SAVED = "set_saved"
    FRIEND_REQUESTED = "friend_requested"
    FRIEND_ACCEPTED = "friend_accepted"
    EVENT_CREATED = "event_created"
    EVENT_RSVP = "event_rsvp"
    EVENT_INVITES_SENT = "event_invites_sent"
    CHAT_CREATED = "chat_created"
    MESSAGE_SENT = "message_sent"


Props = dict[str, str | int | float | bool | None]


class ActivityTracker(Protocol):
    def track(self, event: Event, user_id: str | None, props: Props | None = None) -> None: ...

    async def commit(self) -> None: ...


class DbActivityTracker:
    def __init__(self, session: AsyncSession) -> None:
        self._session = session

    def track(self, event: Event, user_id: str | None, props: Props | None = None) -> None:
        self._session.add(ActivityEvent(name=event.value, user_id=user_id, props=props or None))
        metrics.ACTIVITY.labels(event.value).inc()

    async def commit(self) -> None:
        await self._session.commit()


class NullTracker:
    """Для скриптів і тестів, де аналітика не потрібна."""

    def track(self, event: Event, user_id: str | None, props: Props | None = None) -> None:  # noqa: ARG002
        return None

    async def commit(self) -> None:
        return None
