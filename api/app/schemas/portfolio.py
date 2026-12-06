"""Портфель користувача."""

from datetime import UTC, date, datetime, timedelta
from typing import Annotated, Literal, Self

from pydantic import AfterValidator, BaseModel, Field, field_validator, model_validator

from app.schemas.catalog import DEFAULT_CATEGORY, TcgCategory

Condition = Literal["raw", "graded"]
# Стан raw-картки за шкалою TCGplayer / Cardmarket: Near Mint, Lightly / Moderately / Heavily Played, Damaged.
RawCondition = Literal["NM", "LP", "MP", "HP", "DMG"]
NOTE_MAX = 280
# Найраніша правдоподібна дата: перші картки Pokémon TCG вийшли в 1996 році.
EARLIEST_ACQUIRED = date(1996, 1, 1)
# ID картки джерела: TCGdex (base1-4, sv03.5-001), JustTCG і CardSight (UUID).
# Жорсткий формат: ID потрапляє в URL зовнішнього API.
CARD_ID_PATTERN = r"^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$"
MONEY_DECIMALS = 2


# Гроші на вході округлюємо до центів: однаково для SQLite і Postgres (Numeric(12, 2)).
Money = Annotated[float, Field(ge=0), AfterValidator(lambda v: round(v, MONEY_DECIMALS))]


class PortfolioItemCreate(BaseModel):
    card_id: str = Field(
        pattern=CARD_ID_PATTERN,
        max_length=64,
        description="ID картки з каталогу, напр. 'base1-4' — з /scan → candidates або /sets/{id}/cards",
    )
    category: TcgCategory = Field(default=DEFAULT_CATEGORY, description="З якого каталогу картка")
    quantity: int = Field(default=1, ge=1, le=10_000)
    purchase_price: Money | None = Field(default=None, description="Ціна купівлі за 1 шт., USD")
    condition: Condition = "raw"
    grade_company: str | None = Field(default=None, max_length=20, description="PSA, BGS, CGC… (лише для graded)")
    grade: str | None = Field(default=None, max_length=10, description="Напр. '10', '9.5' (лише для graded)")
    variant: str | None = Field(
        default=None,
        max_length=50,
        description="Варіант ціни TCGplayer: holofoil, normal, reverseHolofoil… Порожньо — обираємо автоматично",
    )
    raw_condition: RawCondition | None = Field(default=None, description="Стан raw-картки: NM, LP, MP, HP, DMG")
    acquired_on: date | None = Field(default=None, description="Коли отримав картку, YYYY-MM-DD")
    note: str | None = Field(default=None, max_length=NOTE_MAX, description="Нотатка власника: де, у кого, обмін…")

    @field_validator("note")
    @classmethod
    def _strip_note(cls, v: str | None) -> str | None:
        return (v or "").strip() or None

    @field_validator("acquired_on")
    @classmethod
    def _plausible_date(cls, v: date | None) -> date | None:
        # +1 день: у користувача на сході вже «завтра» за UTC.
        latest = datetime.now(UTC).date() + timedelta(days=1)
        if v is not None and not EARLIEST_ACQUIRED <= v <= latest:
            raise ValueError("Дата має бути між 1996 роком і сьогоднішнім днем")
        return v

    @model_validator(mode="after")
    def _condition_only_for_raw(self) -> Self:
        if self.condition == "graded" and self.raw_condition is not None:
            raise ValueError("raw_condition — лише для raw-карток; у слаба є grade")
        return self


class PortfolioItem(BaseModel):
    id: int
    card_id: str
    category: TcgCategory = DEFAULT_CATEGORY
    name: str
    set_name: str | None = None
    image: str | None = None
    quantity: int
    purchase_price: float | None = None
    condition: Condition
    grade_company: str | None = None
    grade: str | None = None
    variant: str | None = None
    raw_condition: RawCondition | None = None
    acquired_on: str | None = Field(default=None, description="YYYY-MM-DD")
    note: str | None = None
    added_at: str = Field(description="ISO 8601, UTC")
    unit_value: float | None = Field(default=None, description="Поточна ціна за 1 шт., USD. None — ціни немає")
    total_value: float | None = None
    pnl: float | None = Field(default=None, description="Прибуток / збиток: total_value − purchase_price × quantity")
    price_source: str | None = None
    price_updated: str | None = None


class PortfolioResponse(BaseModel):
    items: list[PortfolioItem]
    total_value: float = Field(description="Сума total_value карток, для яких є ціна, USD")
    total_cost: float | None = Field(default=None, description="Сума витрат на купівлю (лише картки з purchase_price)")
    pnl: float | None = Field(default=None, description="Прибуток / збиток по картках, де відомі і ціна, і купівля")
    currency: str = "USD"
    cards_count: int = Field(description="Скільки карток разом з урахуванням quantity")
    unpriced_items: int = Field(description="Позиції без ціни — не входять у total_value")
    notes: list[str] = []
