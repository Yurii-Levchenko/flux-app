from datetime import UTC, datetime

from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.models import User


async def touch(session: AsyncSession, user_id: str) -> User:
    """Повертає користувача, створюючи його при першому зверненні; оновлює last_seen_at."""
    user = await session.get(User, user_id)
    now = datetime.now(UTC)
    if user is None:
        user = User(id=user_id, created_at=now, last_seen_at=now)
        session.add(user)
        try:
            await session.commit()
        except IntegrityError:  # два перші запити одночасно — користувача вже створив сусідній
            await session.rollback()
            user = await session.get(User, user_id)
            assert user is not None
        return user
    user.last_seen_at = now
    await session.commit()
    return user
