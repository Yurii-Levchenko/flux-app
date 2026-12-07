"""Соцфункції: профіль, друзі, івенти (у стилі Luma), вішліст і теги карток."""

import re
from typing import Annotated, Literal

from pydantic import AfterValidator, AwareDatetime, BaseModel, Field, field_validator, model_validator

from app.schemas.catalog import DEFAULT_CATEGORY, TcgCategory
from app.schemas.portfolio import CARD_ID_PATTERN, Money

# ---------- Профіль ----------
HANDLE_PATTERN = r"^[a-z0-9_.]{3,30}$"
Handle = Annotated[str, AfterValidator(lambda v: v.strip().lower().lstrip("@")), Field(min_length=3, max_length=31)]
Relation = Literal["self", "friend", "incoming", "outgoing", "none"]


def _clean(v: str | None) -> str | None:
    if v is None:
        return None
    v = " ".join(v.split())
    return v or None


class ProfileOut(BaseModel):
    handle: str
    display_name: str
    city: str | None = None
    bio: str | None = None


class ProfileUpdate(BaseModel):
    handle: str = Field(description="Нік: 3–30 символів, латиниця в нижньому регістрі, цифри, _ і .")
    display_name: str = Field(min_length=1, max_length=60)
    city: str | None = Field(default=None, max_length=80)
    bio: str | None = Field(default=None, max_length=200)

    @field_validator("handle", mode="before")
    @classmethod
    def _handle(cls, v: object) -> object:
        return v.strip().lower().lstrip("@") if isinstance(v, str) else v

    @field_validator("handle")
    @classmethod
    def _handle_format(cls, v: str) -> str:
        if not re.fullmatch(HANDLE_PATTERN, v):
            raise ValueError("Нік: 3–30 символів — латиниця, цифри, _ або .")
        return v

    @field_validator("display_name", "city", "bio")
    @classmethod
    def _spaces(cls, v: str | None) -> str | None:
        return _clean(v)

    @model_validator(mode="after")
    def _name(self) -> "ProfileUpdate":
        if not self.display_name:
            raise ValueError("Ім'я не може бути порожнім")
        return self


class UserOut(ProfileOut):
    relation: Relation = "none"
    request_id: int | None = Field(default=None, description="ID запиту в друзі (для incoming / outgoing)")


class FriendRequestOut(BaseModel):
    id: int
    user: ProfileOut
    created_at: str


class FriendsResponse(BaseModel):
    friends: list[ProfileOut]
    incoming: list[FriendRequestOut]
    outgoing: list[FriendRequestOut]


class FriendRequestCreate(BaseModel):
    handle: Handle


# ---------- Вішліст і теги карток ----------
CardTag = Literal["looking", "selling", "trading", "just_got", "to_grade"]
MAX_TAGS = 5
# Картинки — лише з CDN каталогу (TCGdex): у профілі їх бачать інші люди.
IMAGE_PREFIX = "https://assets.tcgdex.net/"


class CardMarkUpdate(BaseModel):
    saved: bool | None = Field(default=None, description="У вішлісті («Збережені»). None — не змінювати")
    tags: list[CardTag] | None = Field(default=None, max_length=MAX_TAGS, description="None — не змінювати")
    # Для карток, яких немає в англійському каталозі цін (напр. японських): назва з каталогу застосунку.
    name: str | None = Field(default=None, max_length=200)
    set_name: str | None = Field(default=None, max_length=200)
    image: str | None = Field(default=None, max_length=500)
    category: TcgCategory | None = Field(
        default=None, description="Гра картки; None — не змінювати (нова позначка — pokemon)"
    )

    @field_validator("tags")
    @classmethod
    def _unique(cls, v: list[str] | None) -> list[str] | None:
        return list(dict.fromkeys(v)) if v is not None else None

    @field_validator("image")
    @classmethod
    def _image(cls, v: str | None) -> str | None:
        if v is not None and not v.startswith((IMAGE_PREFIX, SET_ICON_PREFIX)):
            raise ValueError("Картинка — лише з каталогу карток")
        return v


class CardMarkOut(BaseModel):
    card_id: str = Field(pattern=CARD_ID_PATTERN)
    category: TcgCategory = "pokemon"
    name: str
    set_name: str | None = None
    image: str | None = None
    saved: bool
    tags: list[CardTag]
    updated_at: str


class CardMarksResponse(BaseModel):
    items: list[CardMarkOut]


# ---------- Збережені сети ----------
SetLang = Literal["en", "ja"]
SET_ICON_PREFIX = "https://svgs.scryfall.io/"
SET_ID_PATTERN = r"^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$"  # ID сетів JustTCG довгі (до ~80 символів)


class SavedSetUpdate(BaseModel):
    name: str = Field(min_length=1, max_length=200, description="Назва сету з каталогу застосунку")
    logo: str | None = Field(
        default=None,
        max_length=500,
        description="Лого сету з assets.tcgdex.net (Pokémon) або іконка з svgs.scryfall.io (Magic)",
    )

    @field_validator("logo")
    @classmethod
    def _logo(cls, v: str | None) -> str | None:
        if v is not None and not v.startswith((IMAGE_PREFIX, SET_ICON_PREFIX)):
            raise ValueError("Лого — лише з каталогу карток")
        return v


class SavedSetOut(BaseModel):
    set_id: str
    category: TcgCategory = DEFAULT_CATEGORY
    lang: SetLang
    name: str
    logo: str | None = None
    saved_at: str


class SavedSetsResponse(BaseModel):
    items: list[SavedSetOut]


# ---------- Івенти ----------
EventCategory = Literal["tournament", "trade_night", "meetup", "card_show", "release", "other"]
Visibility = Literal["public", "friends", "private"]
Cover = Literal["navy", "gold", "sky", "sunset", "forest", "berry"]
AttendeeStatus = Literal["going", "interested", "invited", "declined"]
EventScope = Literal["all", "going", "interested", "invited", "hosting", "past"]


class EventFields(BaseModel):
    title: str = Field(min_length=3, max_length=120)
    description: str | None = Field(default=None, max_length=2000)
    category: EventCategory = "meetup"
    starts_at: AwareDatetime
    ends_at: AwareDatetime | None = None
    city: str = Field(min_length=2, max_length=80)
    venue: str | None = Field(default=None, max_length=120)
    address: str | None = Field(default=None, max_length=200)
    lat: float = Field(ge=-90, le=90)
    lng: float = Field(ge=-180, le=180)
    capacity: int | None = Field(default=None, ge=1, le=100_000)
    entry_fee: Money | None = Field(default=None, description="Внесок, USD. None — безкоштовно")
    visibility: Visibility = "public"
    cover: Cover = "navy"

    @field_validator("title", "city", "venue", "address")
    @classmethod
    def _spaces(cls, v: str | None) -> str | None:
        return _clean(v)

    @model_validator(mode="after")
    def _times(self) -> "EventFields":
        if self.ends_at is not None and self.ends_at <= self.starts_at:
            raise ValueError("Кінець має бути пізніше за початок")
        return self


class EventCreate(EventFields):
    pass


class EventUpdate(BaseModel):
    """Часткове оновлення: передай лише поля, які змінюються."""

    title: str | None = Field(default=None, min_length=3, max_length=120)
    description: str | None = Field(default=None, max_length=2000)
    category: EventCategory | None = None
    starts_at: AwareDatetime | None = None
    ends_at: AwareDatetime | None = None
    city: str | None = Field(default=None, min_length=2, max_length=80)
    venue: str | None = Field(default=None, max_length=120)
    address: str | None = Field(default=None, max_length=200)
    lat: float | None = Field(default=None, ge=-90, le=90)
    lng: float | None = Field(default=None, ge=-180, le=180)
    capacity: int | None = Field(default=None, ge=1, le=100_000)
    entry_fee: Money | None = None
    visibility: Visibility | None = None
    cover: Cover | None = None


class EventSummary(BaseModel):
    id: int
    title: str
    category: EventCategory
    starts_at: str
    ends_at: str | None = None
    city: str
    venue: str | None = None
    address: str | None = None
    lat: float
    lng: float
    capacity: int | None = None
    entry_fee: float | None = None
    visibility: Visibility
    cover: Cover
    host: ProfileOut
    going_count: int
    interested_count: int
    my_status: AttendeeStatus | None = Field(default=None, description="Статус поточного користувача")
    is_host: bool = False
    friends_going: list[ProfileOut] = Field(default=[], description="Друзі, які йдуть (до 5)")


class AnnouncementCreate(BaseModel):
    title: str | None = Field(default=None, max_length=120)
    body: str = Field(min_length=1, max_length=4000)

    @field_validator("title")
    @classmethod
    def _spaces(cls, v: str | None) -> str | None:
        return _clean(v) or None

    @field_validator("body")
    @classmethod
    def _body(cls, v: str) -> str:
        v = v.strip()
        if not v:
            raise ValueError("Текст анонсу порожній")
        return v


class AnnouncementOut(BaseModel):
    id: int
    author: ProfileOut
    title: str | None = None
    body: str
    created_at: str
    can_delete: bool = False


class AnnouncementListResponse(BaseModel):
    items: list[AnnouncementOut]


class CohostRequest(BaseModel):
    handle: Handle


class EventDetail(EventSummary):
    description: str | None = None
    going: list[ProfileOut] = Field(default=[], description="Хто йде (до 50)")
    invited_by: ProfileOut | None = None
    can_invite: bool = False
    hosts: list[ProfileOut] = Field(default=[], description="Організатори: головний хост першим, далі співорганізатори")
    can_announce: bool = Field(default=False, description="Поточний користувач — хост або співорганізатор")
    announcements: list[AnnouncementOut] = Field(default=[], description="Останні анонси (до 3), новіші першими")
    announcements_count: int = 0


class EventListResponse(BaseModel):
    items: list[EventSummary]
    total: int


class CityCount(BaseModel):
    city: str
    count: int
    lat: float
    lng: float


class RsvpRequest(BaseModel):
    status: Literal["going", "interested", "declined", "none"]


class InviteRequest(BaseModel):
    handles: list[Handle] = Field(min_length=1, max_length=50)


class InviteResponse(BaseModel):
    invited: int
    skipped: list[str] = Field(description="Ніки, яких не запрошено: не друзі або вже відповіли")


class PublicProfile(UserOut):
    friends_count: int
    tagged_cards: list[CardMarkOut] = Field(description="Картки з тегами: шукаю, продаю, обміняю…")
    hosting: list[EventSummary] = Field(description="Майбутні івенти, які людина організовує")
