"""Залежності роутів. Сервіси збираються тут із контейнера і сесії запиту.

У тестах будь-яку залежність можна підмінити: app.dependency_overrides[get_prices] = lambda: fake.
"""

from typing import Annotated

from fastapi import Depends, Header, Request
from sqlalchemy.ext.asyncio import AsyncSession

from app.container import Container
from app.core.config import Settings
from app.db.session import get_session
from app.repositories.portfolio import PortfolioRepository
from app.repositories.scans import ScanLogRepository
from app.repositories.users import UserRepository
from app.services.portfolio import PortfolioService
from app.services.ports import CardCatalog, CardRecognizer, PriceProvider
from app.services.scan import ScanService

SessionDep = Annotated[AsyncSession, Depends(get_session)]


def get_container(request: Request) -> Container:
    container: Container = request.app.state.container
    return container


ContainerDep = Annotated[Container, Depends(get_container)]


def get_settings(container: ContainerDep) -> Settings:
    return container.settings


def get_prices(container: ContainerDep) -> PriceProvider:
    return container.prices


def get_catalog(container: ContainerDep) -> CardCatalog:
    return container.catalog


def get_recognizer(container: ContainerDep) -> CardRecognizer:
    return container.recognizer


SettingsDep = Annotated[Settings, Depends(get_settings)]
PricesDep = Annotated[PriceProvider, Depends(get_prices)]


# ---------- Користувач ----------
USER_ID_MIN, USER_ID_MAX = 8, 64
_USER_DOC = "Анонімний ID користувача (UUID пристрою)"


async def current_user(
    session: SessionDep,
    user_id: Annotated[
        str, Header(alias="X-User-Id", min_length=USER_ID_MIN, max_length=USER_ID_MAX, description=_USER_DOC)
    ],
) -> str:
    """Обов'язковий X-User-Id. Створює користувача при першому зверненні."""
    await UserRepository(session).touch(user_id)
    return user_id


async def optional_user(
    session: SessionDep,
    user_id: Annotated[
        str | None, Header(alias="X-User-Id", min_length=USER_ID_MIN, max_length=USER_ID_MAX, description=_USER_DOC)
    ] = None,
) -> str | None:
    if user_id is not None:
        await UserRepository(session).touch(user_id)
    return user_id


UserDep = Annotated[str, Depends(current_user)]
OptionalUserDep = Annotated[str | None, Depends(optional_user)]


# ---------- Сервіси ----------
def get_scan_service(
    session: SessionDep,
    container: ContainerDep,
    settings: SettingsDep,
    recognizer: Annotated[CardRecognizer, Depends(get_recognizer)],
    catalog: Annotated[CardCatalog, Depends(get_catalog)],
) -> ScanService:
    return ScanService(
        recognizer=recognizer,
        catalog=catalog,
        logs=ScanLogRepository(session),
        costs=container.scan_costs,
        free_scans_per_month=settings.free_scans_per_month,
    )


def get_portfolio_service(session: SessionDep, prices: PricesDep) -> PortfolioService:
    return PortfolioService(PortfolioRepository(session), prices)


ScanServiceDep = Annotated[ScanService, Depends(get_scan_service)]
PortfolioServiceDep = Annotated[PortfolioService, Depends(get_portfolio_service)]
