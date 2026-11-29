from datetime import UTC, datetime

from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.models import User


class UserRepository:
    def __init__(self, session: AsyncSession) -> None:
        self._session = session

    async def touch(self, user_id: str) -> User:
        """Повертає користувача, створюючи його при першому зверненні; оновлює last_seen_at."""
        now = datetime.now(UTC)
        user = await self._session.get(User, user_id)
        if user is not None:
            user.last_seen_at = now
            await self._session.commit()
            return user

        user = User(id=user_id, created_at=now, last_seen_at=now)
        self._session.add(user)
        try:
            await self._session.commit()
        except IntegrityError:
            # Два перші запити одночасно: користувача вже створив сусідній запит.
            await self._session.rollback()
            existing = await self._session.get(User, user_id)
            if existing is None:
                raise
            return existing
        return user
