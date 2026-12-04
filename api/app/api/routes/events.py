"""Івенти спільноти (як Luma): стрічка, карта, міста, створення й редагування, RSVP, запрошення друзів,
співорганізатори й анонси.

Дивитися публічні івенти можна без акаунта. Створювати, відповідати й запрошувати — лише з акаунтом."""

from datetime import datetime
from typing import Annotated

from fastapi import APIRouter, Query, Response, status

from app.api.deps import AccountDep, EventServiceDep, ViewerDep, write_rate_limit
from app.core.errors import BadRequestError
from app.schemas.social import (
    AnnouncementCreate,
    AnnouncementListResponse,
    AnnouncementOut,
    CityCount,
    CohostRequest,
    EventCategory,
    EventCreate,
    EventDetail,
    EventListResponse,
    EventScope,
    EventUpdate,
    InviteRequest,
    InviteResponse,
    RsvpRequest,
)

router = APIRouter(prefix="/events", tags=["events"])
MAX_LAT, MAX_LNG = 90, 180


def _bbox(raw: str | None) -> tuple[float, float, float, float] | None:
    if not raw:
        return None
    try:
        min_lat, min_lng, max_lat, max_lng = (float(x) for x in raw.split(","))
    except ValueError:
        raise BadRequestError("bbox: min_lat,min_lng,max_lat,max_lng") from None
    if not (-MAX_LAT <= min_lat <= max_lat <= MAX_LAT and -MAX_LNG <= min_lng <= max_lng <= MAX_LNG):
        raise BadRequestError("bbox поза межами карти")
    return min_lat, min_lng, max_lat, max_lng


@router.get("", response_model=EventListResponse, summary="Стрічка івентів: пошук, місто, категорії, карта")
async def list_events(
    service: EventServiceDep,
    viewer: ViewerDep,
    *,
    scope: EventScope = "all",
    city: Annotated[str | None, Query(max_length=80)] = None,
    q: Annotated[str | None, Query(max_length=100, description="Пошук у назві, місті, місці, описі")] = None,
    category: Annotated[list[EventCategory] | None, Query()] = None,
    bbox: Annotated[str | None, Query(description="Видима область карти: min_lat,min_lng,max_lat,max_lng")] = None,
    starts_after: datetime | None = None,
    starts_before: datetime | None = None,
    limit: Annotated[int, Query(ge=1, le=100)] = 50,
    offset: Annotated[int, Query(ge=0)] = 0,
) -> EventListResponse:
    return await service.list_events(
        viewer,
        scope=scope,
        city=city,
        text=q,
        categories=category or (),
        bbox=_bbox(bbox),
        starts_after=starts_after,
        starts_before=starts_before,
        limit=limit,
        offset=offset,
    )


@router.get("/cities", response_model=list[CityCount], summary="Міста з майбутніми івентами")
async def cities(service: EventServiceDep, viewer: ViewerDep) -> list[CityCount]:
    return await service.cities(viewer)


@router.get("/{event_id}", response_model=EventDetail, summary="Сторінка івенту")
async def get_event(event_id: int, service: EventServiceDep, viewer: ViewerDep) -> EventDetail:
    return await service.detail(viewer, event_id)


@router.post(
    "",
    response_model=EventDetail,
    status_code=status.HTTP_201_CREATED,
    dependencies=[write_rate_limit],
    summary="Створити івент",
)
async def create_event(data: EventCreate, service: EventServiceDep, user_id: AccountDep) -> EventDetail:
    return await service.create(user_id, data)


@router.patch("/{event_id}", response_model=EventDetail, dependencies=[write_rate_limit], summary="Редагувати (хост)")
async def update_event(event_id: int, data: EventUpdate, service: EventServiceDep, user_id: AccountDep) -> EventDetail:
    return await service.update(user_id, event_id, data)


@router.delete(
    "/{event_id}", status_code=status.HTTP_204_NO_CONTENT, dependencies=[write_rate_limit], summary="Скасувати (хост)"
)
async def delete_event(event_id: int, service: EventServiceDep, user_id: AccountDep) -> Response:
    await service.delete(user_id, event_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.put(
    "/{event_id}/rsvp", response_model=EventDetail, dependencies=[write_rate_limit], summary="Іду / цікаво / ні"
)
async def rsvp(event_id: int, data: RsvpRequest, service: EventServiceDep, user_id: AccountDep) -> EventDetail:
    return await service.rsvp(user_id, event_id, data)


@router.post(
    "/{event_id}/invites", response_model=InviteResponse, dependencies=[write_rate_limit], summary="Запросити друзів"
)
async def invite(event_id: int, data: InviteRequest, service: EventServiceDep, user_id: AccountDep) -> InviteResponse:
    return await service.invite(user_id, event_id, data)


@router.post(
    "/{event_id}/cohosts",
    response_model=EventDetail,
    dependencies=[write_rate_limit],
    summary="Додати співорганізатора (хост)",
)
async def add_cohost(event_id: int, data: CohostRequest, service: EventServiceDep, user_id: AccountDep) -> EventDetail:
    return await service.add_cohost(user_id, event_id, data.handle)


@router.delete(
    "/{event_id}/cohosts/{handle}",
    response_model=EventDetail,
    dependencies=[write_rate_limit],
    summary="Прибрати співорганізатора (хост)",
)
async def remove_cohost(event_id: int, handle: str, service: EventServiceDep, user_id: AccountDep) -> EventDetail:
    return await service.remove_cohost(user_id, event_id, handle.strip().lower().lstrip("@"))


@router.get("/{event_id}/announcements", response_model=AnnouncementListResponse, summary="Усі анонси івенту")
async def announcements(event_id: int, service: EventServiceDep, viewer: ViewerDep) -> AnnouncementListResponse:
    return await service.announcements(viewer, event_id)


@router.post(
    "/{event_id}/announcements",
    response_model=AnnouncementOut,
    status_code=status.HTTP_201_CREATED,
    dependencies=[write_rate_limit],
    summary="Опублікувати анонс (організатори)",
)
async def announce(
    event_id: int, data: AnnouncementCreate, service: EventServiceDep, user_id: AccountDep
) -> AnnouncementOut:
    return await service.announce(user_id, event_id, data)


@router.delete(
    "/{event_id}/announcements/{announcement_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    dependencies=[write_rate_limit],
    summary="Видалити анонс (автор або хост)",
)
async def delete_announcement(
    event_id: int, announcement_id: int, service: EventServiceDep, user_id: AccountDep
) -> Response:
    await service.delete_announcement(user_id, event_id, announcement_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)
