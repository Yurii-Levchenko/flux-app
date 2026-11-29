"""Спільні залежності роутів: сесія БД і поточний користувач."""

from typing import Annotated

from fastapi import Depends, Header
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.session import get_session
from app.repositories import users

SessionDep = Annotated[AsyncSession, Depends(get_session)]

_USER_HEADER = Header(
    alias="X-User-Id", min_length=8, max_length=64, description="Анонімний ID користувача (UUID пристрою)"
)


async def current_user(session: SessionDep, user_id: Annotated[str, _USER_HEADER]) -> str:
    """Обов'язковий X-User-Id. Створює користувача при першому зверненні."""
    await users.touch(session, user_id)
    return user_id


async def optional_user(
    session: SessionDep,
    user_id: Annotated[str | None, Header(alias="X-User-Id", min_length=8, max_length=64)] = None,
) -> str | None:
    if user_id is None:
        return None
    await users.touch(session, user_id)
    return user_id


UserDep = Annotated[str, Depends(current_user)]
OptionalUserDep = Annotated[str | None, Depends(optional_user)]
