"""Чати: особисті й групові повідомлення між колекціонерами."""

from pydantic import BaseModel, Field, field_validator

from app.schemas.social import Handle, ProfileOut, _clean

MAX_MEMBERS = 20  # разом із тим, хто створює чат


class ChatCreate(BaseModel):
    handles: list[Handle] = Field(min_length=1, max_length=MAX_MEMBERS - 1, description="Кого додати в чат")
    title: str | None = Field(
        default=None, max_length=80, description="Назва групи. Без назви й з одним ніком — особистий чат"
    )

    @field_validator("handles")
    @classmethod
    def _unique(cls, v: list[str]) -> list[str]:
        return list(dict.fromkeys(v))

    @field_validator("title")
    @classmethod
    def _title(cls, v: str | None) -> str | None:
        return _clean(v)


class ChatUpdate(BaseModel):
    title: str = Field(min_length=1, max_length=80, description="Нова назва групи")

    @field_validator("title")
    @classmethod
    def _title(cls, v: str) -> str:
        cleaned = _clean(v)
        if not cleaned:
            raise ValueError("Назва порожня")
        return cleaned


class MembersAdd(BaseModel):
    handles: list[Handle] = Field(min_length=1, max_length=MAX_MEMBERS - 1, description="Кого додати в групу")

    @field_validator("handles")
    @classmethod
    def _unique(cls, v: list[str]) -> list[str]:
        return list(dict.fromkeys(v))


class MessageCreate(BaseModel):
    body: str = Field(min_length=1, max_length=2000)

    @field_validator("body")
    @classmethod
    def _body(cls, v: str) -> str:
        v = v.strip()
        if not v:
            raise ValueError("Повідомлення порожнє")
        return v


class MessageOut(BaseModel):
    id: int
    sender: ProfileOut
    body: str
    created_at: str
    mine: bool = False


class MessagePage(BaseModel):
    items: list[MessageOut] = Field(description="Від старіших до новіших")
    has_more: bool = Field(description="Є старіші повідомлення (для before_id)")


class ChatOut(BaseModel):
    id: int
    is_group: bool
    title: str = Field(description="Назва групи або ім'я співрозмовника")
    members: list[ProfileOut] = Field(description="Інші учасники (без мене)")
    admin: str | None = Field(
        default=None, description="Нік адміна групи: хто створив, а якщо вийшов — найдавніший учасник"
    )
    can_manage: bool = Field(default=False, description="Я адмін: можу прибирати учасників")
    avatar_url: str | None = Field(default=None, description="Фото групи: шлях на цьому API, напр. /chat-avatars/x.jpg")
    last_message: MessageOut | None = None
    unread: int = 0
    updated_at: str


class ChatListResponse(BaseModel):
    items: list[ChatOut]
    unread_total: int


class UnreadResponse(BaseModel):
    unread: int
