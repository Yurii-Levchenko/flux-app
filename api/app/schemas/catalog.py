"""Каталог за категоріями: Pokémon, One Piece, Magic, Yu-Gi-Oh!, Lorcana і спортивні картки (ADR-0014)."""

from typing import Literal

from pydantic import BaseModel, Field

TcgCategory = Literal["pokemon", "onepiece", "magic", "yugioh", "lorcana", "sports"]
DEFAULT_CATEGORY: TcgCategory = "pokemon"
# ID сету джерела: TCGdex (sv03.5), JustTCG (op01-romance-dawn-one-piece-card-game), CardSight (UUID).
SET_ID_PATTERN = r"^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$"


class SetBrief(BaseModel):
    id: str
    name: str
    category: TcgCategory
    series: str | None = Field(default=None, description="Серія (Pokémon) або вид спорту (Basketball…)")
    release_date: str | None = Field(default=None, description="YYYY-MM-DD, якщо джерело його дає")
    year: str | None = None
    card_count: int | None = None
    logo: str | None = Field(
        default=None,
        description="Обкладинка: логотип сету (Pokémon) або фото першої картки, яке точно є в CardSight "
        "(спорт; рахується у фоні). "
        "Шлях, що починається з '/', — відносно адреси API",
    )
    code: str = Field(description="Короткий код для плитки без обкладинки: OP01, EB05, PRIZM WNBA")


class SetsResponse(BaseModel):
    category: TcgCategory
    source: str = Field(description="Звідки каталог: TCGdex, JustTCG, CardSight AI")
    sets: list[SetBrief]


class CardBrief(BaseModel):
    id: str = Field(description="ID картки для /price/{card_id}?category=… і POST /portfolio")
    name: str
    category: TcgCategory
    number: str | None = None
    set_id: str
    set_name: str | None = None
    rarity: str | None = Field(default=None, description="Рідкісність (TCG) або підсет (спорт: Base Set, Autographs…)")
    image: str | None = Field(
        default=None, description="URL зображення. Шлях, що починається з '/', — відносно адреси API"
    )
    price: float | None = Field(default=None, description="Ринкова ціна raw, USD, якщо джерело дає її в списку")


class SetCardsResponse(BaseModel):
    category: TcgCategory
    source: str
    set_id: str
    cards: list[CardBrief]
    offset: int = 0
    next_offset: int | None = Field(default=None, description="Для наступної сторінки; None — це остання")
