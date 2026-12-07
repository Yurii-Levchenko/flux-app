"""Чати: особисті й групові повідомлення. Лише з акаунтом.

Нові повідомлення застосунок забирає опитуванням: `GET /chats/{id}/messages?after_id=…`."""

from typing import Annotated

from fastapi import APIRouter, Query, Response, status

from app.api.deps import AccountDep, ChatServiceDep, write_rate_limit
from app.schemas.chats import (
    ChatCreate,
    ChatListResponse,
    ChatOut,
    ChatUpdate,
    MembersAdd,
    MessageCreate,
    MessageOut,
    MessagePage,
    UnreadResponse,
)

router = APIRouter(prefix="/chats", tags=["chats"])


@router.get("", response_model=ChatListResponse, summary="Мої чати: новіші розмови першими")
async def list_chats(service: ChatServiceDep, user_id: AccountDep) -> ChatListResponse:
    return await service.my_chats(user_id)


@router.get("/unread", response_model=UnreadResponse, summary="Скільки непрочитаних (для значка)")
async def unread(service: ChatServiceDep, user_id: AccountDep) -> UnreadResponse:
    return UnreadResponse(unread=await service.unread(user_id))


@router.post(
    "",
    response_model=ChatOut,
    dependencies=[write_rate_limit],
    summary="Новий чат. Один нік без назви — особистий (повторно повертає той самий), інакше груповий",
)
async def create_chat(data: ChatCreate, service: ChatServiceDep, user_id: AccountDep) -> ChatOut:
    return await service.create(user_id, data)


@router.get("/{chat_id}", response_model=ChatOut, summary="Чат: назва й учасники")
async def get_chat(chat_id: int, service: ChatServiceDep, user_id: AccountDep) -> ChatOut:
    return await service.get(user_id, chat_id)


@router.patch(
    "/{chat_id}",
    response_model=ChatOut,
    dependencies=[write_rate_limit],
    summary="Перейменувати групу (будь-хто з учасників)",
)
async def rename_chat(chat_id: int, data: ChatUpdate, service: ChatServiceDep, user_id: AccountDep) -> ChatOut:
    return await service.rename(user_id, chat_id, data)


@router.post(
    "/{chat_id}/members",
    response_model=ChatOut,
    dependencies=[write_rate_limit],
    summary="Додати людей у групу (будь-хто з учасників, разом до 20)",
)
async def add_members(chat_id: int, data: MembersAdd, service: ChatServiceDep, user_id: AccountDep) -> ChatOut:
    return await service.add_members(user_id, chat_id, data)


@router.delete(
    "/{chat_id}/members/{handle}",
    response_model=ChatOut,
    dependencies=[write_rate_limit],
    summary="Прибрати учасника з групи (лише адмін)",
)
async def remove_member(chat_id: int, handle: str, service: ChatServiceDep, user_id: AccountDep) -> ChatOut:
    return await service.remove_member(user_id, chat_id, handle)


@router.post(
    "/{chat_id}/leave",
    status_code=status.HTTP_204_NO_CONTENT,
    dependencies=[write_rate_limit],
    summary="Вийти з групового чату",
)
async def leave_chat(chat_id: int, service: ChatServiceDep, user_id: AccountDep) -> Response:
    await service.leave(user_id, chat_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.get("/{chat_id}/messages", response_model=MessagePage, summary="Повідомлення від старіших до новіших")
async def messages(
    chat_id: int,
    *,
    service: ChatServiceDep,
    user_id: AccountDep,
    before_id: Annotated[int | None, Query(ge=1, description="Старіші за це повідомлення (гортання вгору)")] = None,
    after_id: Annotated[int | None, Query(ge=0, description="Новіші за це повідомлення (опитування)")] = None,
    limit: Annotated[int, Query(ge=1, le=100)] = 50,
) -> MessagePage:
    return await service.messages(user_id, chat_id, before_id=before_id, after_id=after_id, limit=limit)


@router.post(
    "/{chat_id}/messages",
    response_model=MessageOut,
    status_code=status.HTTP_201_CREATED,
    dependencies=[write_rate_limit],
    summary="Написати в чат",
)
async def send(chat_id: int, data: MessageCreate, service: ChatServiceDep, user_id: AccountDep) -> MessageOut:
    return await service.send(user_id, chat_id, data)


@router.post("/{chat_id}/read", status_code=status.HTTP_204_NO_CONTENT, summary="Позначити все прочитаним")
async def read(chat_id: int, service: ChatServiceDep, user_id: AccountDep) -> Response:
    await service.read(user_id, chat_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)
