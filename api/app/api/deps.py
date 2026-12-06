"""Залежності роутів: сесія БД, автентифікація, обмеження частоти, сервіси.

У тестах будь-яку залежність можна підмінити: app.dependency_overrides[get_prices] = lambda: fake.
"""

import logging
from collections.abc import Awaitable, Callable
from typing import Annotated

from fastapi import Depends, Header, Request
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth.principal import USER_ID_PATTERN, Principal, device_principal, parse_device_id
from app.container import Container
from app.core.config import Settings
from app.core.errors import AuthenticationError, ForbiddenError, LimitExceededError, ServiceUnavailableError
from app.core.rate_limit import RateLimiter
from app.db.session import get_session
from app.observability import metrics
from app.observability.context import user_ref, user_ref_var
from app.repositories.chats import ChatRepository
from app.repositories.events import EventRepository
from app.repositories.portfolio import PortfolioRepository
from app.repositories.prices import PriceSnapshotRepository
from app.repositories.scans import ScanLogRepository
from app.repositories.social import CardMarkRepository, FriendshipRepository, ProfileRepository, SavedSetRepository
from app.repositories.users import UserRepository
from app.schemas import TcgCategory
from app.services.account import AccountService
from app.services.card_art import SameArtImages
from app.services.activity import DbActivityTracker, Event
from app.services.chats import ChatService
from app.services.events import EventService
from app.services.grading import GradeAdviceService
from app.services.portfolio import PortfolioService
from app.services.ports import CardCatalog, CardRecognizer, GradedPriceProvider, PriceProvider, SetCatalog
from app.services.price_history import PriceHistoryService
from app.services.pricing import CardPriceService
from app.services.scan import ScanService
from app.services.sets import SetsService
from app.services.social import SocialService
from app.services.sports_catalog import CardSightCatalog

log = logging.getLogger("flux.auth")

SessionDep = Annotated[AsyncSession, Depends(get_session)]


def get_container(request: Request) -> Container:
    container: Container = request.app.state.container
    return container


ContainerDep = Annotated[Container, Depends(get_container)]


def get_settings(container: ContainerDep) -> Settings:
    return container.settings


def get_prices(container: ContainerDep) -> PriceProvider:
    return container.prices


def get_graded_prices(container: ContainerDep) -> GradedPriceProvider | None:
    return container.graded_prices


def get_catalogs(container: ContainerDep) -> dict[TcgCategory, SetCatalog]:
    return container.catalogs


def get_sports_catalog(container: ContainerDep) -> CardSightCatalog | None:
    return container.sports


def get_catalog(container: ContainerDep) -> CardCatalog:
    return container.catalog


def get_recognizer(container: ContainerDep) -> CardRecognizer:
    return container.recognizer


def get_same_art(container: ContainerDep) -> SameArtImages | None:
    return container.same_art


SettingsDep = Annotated[Settings, Depends(get_settings)]
PricesDep = Annotated[PriceProvider, Depends(get_prices)]
GradedPricesDep = Annotated[GradedPriceProvider | None, Depends(get_graded_prices)]
CatalogsDep = Annotated[dict[TcgCategory, SetCatalog], Depends(get_catalogs)]
SportsCatalogDep = Annotated[CardSightCatalog | None, Depends(get_sports_catalog)]
SameArtDep = Annotated[SameArtImages | None, Depends(get_same_art)]


def get_card_price_service(prices: PricesDep, graded: GradedPricesDep, catalogs: CatalogsDep) -> CardPriceService:
    return CardPriceService(prices, graded, catalogs)


CardPriceServiceDep = Annotated[CardPriceService, Depends(get_card_price_service)]


def get_price_history_service(session: SessionDep) -> PriceHistoryService:
    return PriceHistoryService(PriceSnapshotRepository(session))


PriceHistoryServiceDep = Annotated[PriceHistoryService, Depends(get_price_history_service)]


def get_grade_advice_service(card_prices: CardPriceServiceDep) -> GradeAdviceService:
    return GradeAdviceService(card_prices)


GradeAdviceServiceDep = Annotated[GradeAdviceService, Depends(get_grade_advice_service)]


# ---------- Автентифікація ----------
_bearer = HTTPBearer(auto_error=False, description="Access-токен Supabase Auth")
BearerDep = Annotated[HTTPAuthorizationCredentials | None, Depends(_bearer)]
DevUserHeader = Annotated[
    str | None,
    Header(alias="X-User-Id", description="Лише AUTH_MODE=dev (локальна розробка): ID користувача без токена"),
]
DeviceIdHeader = Annotated[
    str | None,
    Header(
        alias="X-Device-Id",
        description="Вхід без реєстрації: UUID, який застосунок генерує при першому запуску і зберігає на пристрої",
    ),
]


async def _authenticate(
    container: Container,
    bearer: HTTPAuthorizationCredentials | None,
    dev_user: str | None,
    device_id: str | None = None,
) -> Principal | None:
    """Principal з токена, X-Device-Id або (dev) X-User-Id; None — запит без облікових даних."""
    if container.settings.auth_mode == "dev" and dev_user is not None:
        if not USER_ID_PATTERN.fullmatch(dev_user):
            raise AuthenticationError("invalid dev user id")
        return Principal(user_id=dev_user, provider="dev")

    if bearer is None or container.settings.auth_mode == "dev":
        return _device(container, device_id)
    verifier = container.token_verifier
    if verifier is None:  # конфігурація перевіряється при старті; сюди не маємо потрапити
        raise ServiceUnavailableError("Автентифікацію не налаштовано")
    return await verifier.verify(bearer.credentials)


def _device(container: Container, raw: str | None) -> Principal | None:
    """Портфель без реєстрації: користувача визначає device_id, який генерує застосунок."""
    if raw is None or not container.settings.device_auth_enabled:
        return None
    device_id = parse_device_id(raw)
    if device_id is None:
        raise AuthenticationError("invalid device id")
    return device_principal(device_id)


async def optional_principal(
    request: Request,
    session: SessionDep,
    container: ContainerDep,
    bearer: BearerDep,
    *,
    dev_user: DevUserHeader = None,
    device_id: DeviceIdHeader = None,
) -> Principal | None:
    try:
        principal = await _authenticate(container, bearer, dev_user, device_id)
    except AuthenticationError as e:
        # Причину — в лог (без токена), клієнту — загальна 401 (OWASP A07, A09).
        client = request.client.host if request.client else "-"
        log.warning("auth failed: %s (client=%s, path=%s)", e.reason, client, request.url.path)
        raise
    if principal is not None:
        user_ref_var.set(user_ref(principal.user_id))
        user = await UserRepository(session).touch(principal)
        if user.is_new:
            tracker = DbActivityTracker(session)
            tracker.track(Event.USER_SIGNED_UP, principal.user_id, {"provider": principal.provider})
            await tracker.commit()
    return principal


async def current_principal(principal: Annotated[Principal | None, Depends(optional_principal)]) -> Principal:
    if principal is None:
        raise AuthenticationError("missing credentials")
    return principal


PrincipalDep = Annotated[Principal, Depends(current_principal)]
OptionalPrincipalDep = Annotated[Principal | None, Depends(optional_principal)]


async def current_user_id(principal: PrincipalDep) -> str:
    return principal.user_id


UserDep = Annotated[str, Depends(current_user_id)]


async def account_user_id(principal: PrincipalDep) -> str:
    """Соцфункції (друзі, створення івентів, RSVP) — лише з акаунтом: людину мають знаходити за профілем,
    а ID пристрою зникає разом із застосунком."""
    if principal.is_anonymous:
        raise ForbiddenError("Увійди в акаунт, щоб користуватися цією функцією", code="account_required")
    return principal.user_id


AccountDep = Annotated[str, Depends(account_user_id)]


async def optional_user_id(principal: OptionalPrincipalDep) -> str | None:
    return principal.user_id if principal else None


ViewerDep = Annotated[str | None, Depends(optional_user_id)]


# ---------- Обмеження частоти ----------
def rate_limited(pick: Callable[[Container], RateLimiter], bucket: str) -> Callable[..., Awaitable[None]]:
    """Ключ — користувач, а для запитів без входу — IP. 429 з Retry-After."""

    async def check(request: Request, container: ContainerDep, principal: OptionalPrincipalDep) -> None:
        who = principal.user_id if principal else f"ip:{request.client.host if request.client else '-'}"
        retry_after = pick(container).hit(f"{bucket}:{who}")
        if retry_after is not None:
            metrics.RATE_LIMITED.labels(bucket).inc()
            raise LimitExceededError(
                "Забагато запитів, спробуй трохи пізніше", headers={"Retry-After": str(max(1, int(retry_after)))}
            )

    return check


scan_rate_limit = Depends(rate_limited(lambda c: c.scan_limiter, "scan"))
write_rate_limit = Depends(rate_limited(lambda c: c.write_limiter, "write"))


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
        activity=DbActivityTracker(session),
    )


def get_portfolio_service(session: SessionDep, prices: PricesDep, catalogs: CatalogsDep) -> PortfolioService:
    return PortfolioService(PortfolioRepository(session), prices, DbActivityTracker(session), catalogs)


def get_sets_service(catalogs: CatalogsDep) -> SetsService:
    return SetsService(catalogs)


def get_account_service(session: SessionDep, container: ContainerDep) -> AccountService:
    return AccountService(
        UserRepository(session),
        PortfolioRepository(session),
        ScanLogRepository(session),
        DbActivityTracker(session),
        marks=CardMarkRepository(session),
        profiles=ProfileRepository(session),
        saved_sets=SavedSetRepository(session),
        auth_admin=container.auth_admin,
    )


def get_event_service(session: SessionDep) -> EventService:
    return EventService(
        EventRepository(session), ProfileRepository(session), FriendshipRepository(session), DbActivityTracker(session)
    )


def get_social_service(
    session: SessionDep, events: Annotated[EventService, Depends(get_event_service)]
) -> SocialService:
    return SocialService(
        ProfileRepository(session),
        FriendshipRepository(session),
        CardMarkRepository(session),
        events,
        DbActivityTracker(session),
        saved_sets=SavedSetRepository(session),
    )


ScanServiceDep = Annotated[ScanService, Depends(get_scan_service)]
PortfolioServiceDep = Annotated[PortfolioService, Depends(get_portfolio_service)]
SetsServiceDep = Annotated[SetsService, Depends(get_sets_service)]
AccountServiceDep = Annotated[AccountService, Depends(get_account_service)]
EventServiceDep = Annotated[EventService, Depends(get_event_service)]
SocialServiceDep = Annotated[SocialService, Depends(get_social_service)]


def get_chat_service(session: SessionDep) -> ChatService:
    return ChatService(ChatRepository(session), ProfileRepository(session), DbActivityTracker(session))


ChatServiceDep = Annotated[ChatService, Depends(get_chat_service)]
