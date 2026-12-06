"""Каталог за категоріями: сети, картки сету, зображення спортивних карток (ADR-0014)."""

from typing import Annotated

from fastapi import APIRouter, Path, Query, Response

from app.api.deps import SetsServiceDep, SportsCatalogDep
from app.core.errors import NotFoundError, ServiceUnavailableError
from app.schemas import DEFAULT_CATEGORY, SetCardsResponse, SetsResponse, TcgCategory
from app.schemas.catalog import SET_ID_PATTERN
from app.schemas.portfolio import CARD_ID_PATTERN
from app.services.images import sniff_media_type
from app.services.sets import SOURCE_NOT_CONFIGURED_CODE

router = APIRouter(tags=["catalog"])

CategoryQuery = Annotated[TcgCategory, Query(description="pokemon | onepiece | magic | yugioh | lorcana | sports")]
SetId = Annotated[str, Path(pattern=SET_ID_PATTERN, max_length=128, description="ID сету з GET /sets")]
CardId = Annotated[str, Path(pattern=CARD_ID_PATTERN, max_length=64)]
# Браузер і застосунок кешують зображення на добу; ми — так само (умови CardSight: лише короткостроковий кеш).
IMAGE_CACHE_CONTROL = "public, max-age=86400"
NOT_CONFIGURED_MESSAGE = "Зображення спортивних карток зараз недоступні: джерело даних не налаштоване."


@router.get("/sets", response_model=SetsResponse, summary="Сети категорії, нові першими")
async def list_sets(service: SetsServiceDep, category: CategoryQuery = DEFAULT_CATEGORY) -> SetsResponse:
    return await service.list_sets(category)


@router.get("/sets/{set_id}/cards", response_model=SetCardsResponse, summary="Картки сету (сторінками)")
async def set_cards(
    set_id: SetId,
    service: SetsServiceDep,
    category: CategoryQuery = DEFAULT_CATEGORY,
    offset: Annotated[int, Query(ge=0, le=100_000, description="next_offset з попередньої сторінки")] = 0,
) -> SetCardsResponse:
    return await service.set_cards(category, set_id, offset)


@router.get(
    "/images/sports/{card_id}",
    response_class=Response,
    responses={200: {"content": {"image/jpeg": {}}}},
    summary="Зображення спортивної картки (CardSight AI)",
)
async def sports_image(card_id: CardId, sports: SportsCatalogDep) -> Response:
    if sports is None:
        raise ServiceUnavailableError(NOT_CONFIGURED_MESSAGE, code=SOURCE_NOT_CONFIGURED_CODE)
    data = await sports.image(card_id)
    media_type = sniff_media_type(data) if data else None
    if data is None or media_type is None:
        raise NotFoundError("Зображення картки не знайдено")
    # Застосунок у вебі — інший сайт (інший порт локально, інший піддомен onrender.com на проді):
    # з типовим same-site браузер блокує <img>. Фото публічні, тож дозволяємо будь-якому сайту.
    headers = {"Cache-Control": IMAGE_CACHE_CONTROL, "Cross-Origin-Resource-Policy": "cross-origin"}
    return Response(content=data, media_type=media_type, headers=headers)
