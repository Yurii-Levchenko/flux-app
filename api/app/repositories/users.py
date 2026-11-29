from datetime import UTC, datetime, timedelta

from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth.principal import Principal
from app.db.models import User

# last_seen оновлюємо не частіше — інакше кожен запит був би записом у БД.
LAST_SEEN_RESOLUTION = timedelta(minutes=5)


class UserRepository:
    def __init__(self, session: AsyncSession) -> None:
        self._session = session

    async def get(self, user_id: str) -> User | None:
        return await self._session.get(User, user_id)

    async def touch(self, principal: Principal, now: datetime | None = None) -> User:
        """Повертає користувача, створюючи його при першому зверненні. Синхронізує тип входу
        (анонімний → Google тощо, коли користувач прив'язав акаунт)."""
        now = now or datetime.now(UTC)
        user = await self._session.get(User, principal.user_id)
        if user is None:
            created = await self._create(principal, now)
            created.is_new = True
            return created
        user.is_new = False

        changed = False
        last_seen = user.last_seen_at if user.last_seen_at.tzinfo else user.last_seen_at.replace(tzinfo=UTC)
        if now - last_seen >= LAST_SEEN_RESOLUTION:
            user.last_seen_at = now
            changed = True
        if (user.is_anonymous, user.auth_provider) != (principal.is_anonymous, principal.provider):
            user.is_anonymous, user.auth_provider = principal.is_anonymous, principal.provider
            changed = True
        if changed:
            await self._session.commit()
        return user

    async def delete(self, user_id: str) -> bool:
        """Видаляє користувача; портфель видаляється каскадом, журнал сканів знеособлюється (user_id = NULL)."""
        user = await self._session.get(User, user_id)
        if user is None:
            return False
        await self._session.delete(user)
        await self._session.commit()
        return True

    async def _create(self, principal: Principal, now: datetime) -> User:
        user = User(
            id=principal.user_id,
            is_anonymous=principal.is_anonymous,
            auth_provider=principal.provider,
            created_at=now,
            last_seen_at=now,
        )
        self._session.add(user)
        try:
            await self._session.commit()
        except IntegrityError:
            # Два перші запити одночасно: користувача вже створив сусідній запит.
            await self._session.rollback()
            existing = await self._session.get(User, principal.user_id)
            if existing is None:
                raise
            return existing
        return user
