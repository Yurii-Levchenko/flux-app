"""Акаунт: профіль, експорт усіх даних користувача і повне видалення."""

import logging

from app.auth.principal import DEVICE_USER_PREFIX
from app.core.errors import BadRequestError, NotFoundError
from app.core.time import iso
from app.repositories.portfolio import PortfolioRepository
from app.repositories.scans import ScanLogRepository
from app.repositories.users import UserRepository
from app.schemas import AccountExport, ClaimDeviceResponse, ExportedPortfolioItem, ExportedScan, MeResponse
from app.services.activity import ActivityTracker, Event, NullTracker

log = logging.getLogger("flux.account")
USER_NOT_FOUND = "Користувача не знайдено"


class AccountService:
    def __init__(
        self,
        users: UserRepository,
        portfolio: PortfolioRepository,
        scans: ScanLogRepository,
        activity: ActivityTracker | None = None,
    ) -> None:
        self._activity = activity or NullTracker()
        self._users = users
        self._portfolio = portfolio
        self._scans = scans

    async def me(self, user_id: str) -> MeResponse:
        user = await self._users.get(user_id)
        if user is None:
            raise NotFoundError(USER_NOT_FOUND)
        items = await self._portfolio.list_for_user(user_id)
        return MeResponse(
            user_id=user.id,
            is_anonymous=user.is_anonymous,
            auth_provider=user.auth_provider,
            created_at=iso(user.created_at),
            portfolio_items=len(items),
        )

    async def export(self, user_id: str) -> AccountExport:
        profile = await self.me(user_id)
        items = await self._portfolio.list_for_user(user_id)
        scans = await self._scans.list_for_user(user_id)
        self._activity.track(Event.DATA_EXPORTED, user_id)
        await self._activity.commit()
        return AccountExport(
            profile=profile,
            portfolio=[
                ExportedPortfolioItem(
                    card_id=i.card_id,
                    name=i.name,
                    set_name=i.set_name,
                    quantity=i.quantity,
                    purchase_price=i.purchase_price,
                    condition=i.condition,
                    grade_company=i.grade_company,
                    grade=i.grade,
                    variant=i.variant,
                    added_at=iso(i.created_at),
                )
                for i in items
            ],
            scans=[
                ExportedScan(
                    scanned_at=iso(s.created_at),
                    success=s.success,
                    category=s.category,
                    name=s.name,
                    set_name=s.set_name,
                    number=s.number,
                    confidence=s.confidence,
                )
                for s in scans
            ],
        )

    async def delete(self, user_id: str) -> None:
        """Портфель видаляється, журнал сканів знеособлюється (для статистики вартості без прив'язки до людини)."""
        self._activity.track(Event.ACCOUNT_DELETED, None)  # без user_id: подія лишається, людина зникає
        if not await self._users.delete(user_id):
            raise NotFoundError(USER_NOT_FOUND)
        log.info("account deleted")  # без ID: після видалення людину не можна ідентифікувати з логів

    async def claim_device(self, user_id: str, device_user_id: str) -> ClaimDeviceResponse:
        """Після входу в акаунт колекція, зібрана без реєстрації, переходить в акаунт. Профіль пристрою видаляється."""
        if user_id.startswith(DEVICE_USER_PREFIX):
            raise BadRequestError("Спочатку увійди в акаунт")
        moved = await self._portfolio.move_all(device_user_id, user_id)
        await self._users.delete(device_user_id)
        log.info("device portfolio claimed: %d items", moved)
        return ClaimDeviceResponse(moved_items=moved)
