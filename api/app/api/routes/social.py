"""Профіль, друзі, пошук людей, вішліст і теги карток."""

from typing import Annotated

from fastapi import APIRouter, Path, Query, Response, status

from app.api.deps import AccountDep, PricesDep, SocialServiceDep, UserDep, ViewerDep, write_rate_limit
from app.schemas.catalog import DEFAULT_CATEGORY, TcgCategory
from app.schemas.portfolio import CARD_ID_PATTERN
from app.schemas.social import (
    SET_ID_PATTERN,
    CardMarkOut,
    CardMarksResponse,
    CardMarkUpdate,
    FriendRequestCreate,
    FriendsResponse,
    ProfileOut,
    ProfileUpdate,
    PublicProfile,
    SavedSetOut,
    SavedSetsResponse,
    SavedSetUpdate,
    SetLang,
    UserOut,
)

router = APIRouter(tags=["social"])
CardId = Annotated[str, Path(pattern=CARD_ID_PATTERN, max_length=64)]
SetId = Annotated[str, Path(pattern=SET_ID_PATTERN, max_length=128)]
SetCategory = Annotated[TcgCategory, Query(description="Категорія сету; для всіх, крім Pokémon, lang — en")]


# ---------- Профіль ----------
@router.get("/me/profile", response_model=ProfileOut, summary="Мій профіль (створюється при першому запиті)")
async def my_profile(service: SocialServiceDep, user_id: AccountDep) -> ProfileOut:
    return await service.my_profile(user_id)


@router.put(
    "/me/profile", response_model=ProfileOut, dependencies=[write_rate_limit], summary="Змінити нік, ім'я, місто"
)
async def update_profile(data: ProfileUpdate, service: SocialServiceDep, user_id: AccountDep) -> ProfileOut:
    return await service.update_profile(user_id, data)


# ---------- Люди й друзі ----------
@router.get("/users/search", response_model=list[UserOut], summary="Пошук людей за ніком або ім'ям")
async def search_users(
    service: SocialServiceDep, user_id: AccountDep, q: Annotated[str, Query(min_length=1, max_length=40)]
) -> list[UserOut]:
    return await service.search_users(user_id, q)


@router.get("/users/{handle}", response_model=PublicProfile, summary="Профіль людини: теги карток, її івенти")
async def public_profile(handle: str, service: SocialServiceDep, viewer: ViewerDep) -> PublicProfile:
    return await service.public_profile(viewer, handle)


@router.get("/friends", response_model=FriendsResponse, summary="Друзі, вхідні й вихідні запити")
async def friends(service: SocialServiceDep, user_id: AccountDep) -> FriendsResponse:
    return await service.friends(user_id)


@router.post(
    "/friends/requests",
    response_model=UserOut,
    status_code=status.HTTP_201_CREATED,
    dependencies=[write_rate_limit],
    summary="Додати в друзі (за ніком)",
)
async def request_friend(data: FriendRequestCreate, service: SocialServiceDep, user_id: AccountDep) -> UserOut:
    return await service.request_friend(user_id, data.handle)


@router.post(
    "/friends/requests/{request_id}/accept",
    response_model=ProfileOut,
    dependencies=[write_rate_limit],
    summary="Прийняти запит",
)
async def accept_request(request_id: int, service: SocialServiceDep, user_id: AccountDep) -> ProfileOut:
    return await service.accept_request(user_id, request_id)


@router.delete(
    "/friends/requests/{request_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    dependencies=[write_rate_limit],
    summary="Відхилити або скасувати запит",
)
async def drop_request(request_id: int, service: SocialServiceDep, user_id: AccountDep) -> Response:
    await service.drop_request(user_id, request_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.delete(
    "/friends/{handle}",
    status_code=status.HTTP_204_NO_CONTENT,
    dependencies=[write_rate_limit],
    summary="Видалити з друзів",
)
async def remove_friend(handle: str, service: SocialServiceDep, user_id: AccountDep) -> Response:
    await service.remove_friend(user_id, handle)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


# ---------- Вішліст і теги (працює і без акаунта) ----------
@router.get("/marks", response_model=CardMarksResponse, summary="Збережені картки й теги")
async def marks(service: SocialServiceDep, user_id: UserDep) -> CardMarksResponse:
    return await service.marks(user_id)


@router.put(
    "/marks/{card_id}",
    response_model=CardMarkOut | None,
    dependencies=[write_rate_limit],
    summary="Зберегти картку або змінити теги. null — картку прибрано звідусіль",
)
async def update_mark(
    card_id: CardId, data: CardMarkUpdate, service: SocialServiceDep, prices: PricesDep, user_id: UserDep
) -> CardMarkOut | None:
    return await service.update_mark(user_id, card_id, data, prices)


@router.delete(
    "/marks/{card_id}", status_code=status.HTTP_204_NO_CONTENT, dependencies=[write_rate_limit], summary="Прибрати"
)
async def remove_mark(card_id: CardId, service: SocialServiceDep, user_id: UserDep) -> Response:
    await service.remove_mark(user_id, card_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


# ---------- Збережені сети (працює і без акаунта) ----------
@router.get("/saved-sets", response_model=SavedSetsResponse, summary="Збережені сети")
async def saved_sets(service: SocialServiceDep, user_id: UserDep) -> SavedSetsResponse:
    return await service.saved_sets(user_id)


@router.put(
    "/saved-sets/{lang}/{set_id}",
    response_model=SavedSetOut,
    dependencies=[write_rate_limit],
    summary="Зберегти сет",
)
async def save_set(  # noqa: PLR0917 — параметри шляху, запиту й залежності FastAPI
    lang: SetLang,
    set_id: SetId,
    data: SavedSetUpdate,
    service: SocialServiceDep,
    user_id: UserDep,
    category: SetCategory = DEFAULT_CATEGORY,
) -> SavedSetOut:
    return await service.save_set(user_id, lang, set_id, data, category)


@router.delete(
    "/saved-sets/{lang}/{set_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    dependencies=[write_rate_limit],
    summary="Прибрати сет зі збережених",
)
async def remove_set(
    lang: SetLang, set_id: SetId, service: SocialServiceDep, user_id: UserDep, category: SetCategory = DEFAULT_CATEGORY
) -> Response:
    await service.remove_set(user_id, lang, set_id, category)
    return Response(status_code=status.HTTP_204_NO_CONTENT)
