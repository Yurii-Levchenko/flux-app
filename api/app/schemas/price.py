"""Ціни картки."""

from datetime import date
from typing import Literal

from pydantic import BaseModel, Field

from app.schemas.catalog import DEFAULT_CATEGORY, TcgCategory


class PricePoint(BaseModel):
    source: str = Field(description="Звідки ціна, напр. 'TCGplayer (via TCGdex)'")
    currency: str
    low: float | None = None
    market: float | None = None
    high: float | None = None
    updated: str | None = None
    variant: str | None = None


class CardmarketTrend(BaseModel):
    source: str
    currency: str
    avg1: float | None = None
    avg7: float | None = None
    avg30: float | None = None
    trend: float | None = None
    updated: str | None = None


class PriceResponse(BaseModel):
    card_id: str
    category: TcgCategory = DEFAULT_CATEGORY
    lang: Literal["en", "ja"] = Field(default="en", description="ja — японська картка (японський каталог TCGdex)")
    name: str
    number: str | None = Field(default=None, description="Номер картки в сеті, як надруковано")
    set_name: str | None = None
    image: str | None = Field(
        default=None, description="URL зображення. Шлях, що починається з '/', — відносно адреси API"
    )
    image_source: str | None = Field(
        default=None, description="Звідки фото, якщо не з джерела цін: Scryfall (Magic), optcgapi.com (One Piece)"
    )
    raw: list[PricePoint]
    graded: dict[str, float] | None = Field(
        default=None, description="PSA 9 / PSA 10, USD. None — для картки або гри немає цін з грейдом"
    )
    graded_source: str | None = Field(
        default=None, description="Звідки ціни з грейдом: PokemonPriceTracker, CardSight AI"
    )
    trend: CardmarketTrend | None = Field(
        default=None, description="Середні ціни Cardmarket за 1 / 7 / 30 днів і тренд — короткий тренд без історії"
    )
    notes: list[str] = []


class HistoryPoint(BaseModel):
    day: date
    market: float


class PriceSeries(BaseModel):
    source: str
    variant: str
    currency: str
    points: list[HistoryPoint]


class PriceHistoryResponse(BaseModel):
    card_id: str
    since: date | None = Field(default=None, description="Перший день, за який є знімок; None — історії ще немає")
    series: list[PriceSeries]


class SnapshotRunResponse(BaseModel):
    started: bool = Field(description="False — сьогодні прохід уже був (або ще триває)")
    cards: int = Field(description="Скільки карток із колекцій і вішлістів буде перевірено")


class CardArt(BaseModel):
    id: str = Field(description="ID японської картки з запиту")
    image: str = Field(description="URL фото того самого арту з іншого випуску")
    source: str = Field(description="Звідки фото, напр. «TCGdex (SV9 #033)»")


class CardArtResponse(BaseModel):
    items: list[CardArt] = Field(description="Лише картки, для яких фото знайшлося")


class FxResponse(BaseModel):
    eur_usd: float | None = Field(
        description="Доларів за 1 євро. Курс з налаштувань сервера (EUR_USD_RATE), не біржовий; None — не задано"
    )
    source: str = "EUR_USD_RATE (server setting)"
