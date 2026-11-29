"""Портфель користувача."""

from typing import Annotated, Literal

from pydantic import AfterValidator, BaseModel, Field

Condition = Literal["raw", "graded"]
# ID картки TCGdex, напр. base1-4, sv03.5-001. Жорсткий формат: ID потрапляє в URL зовнішнього API.
CARD_ID_PATTERN = r"^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$"
MONEY_DECIMALS = 2


# Гроші на вході округлюємо до центів: однаково для SQLite і Postgres (Numeric(12, 2)).
Money = Annotated[float, Field(ge=0), AfterValidator(lambda v: round(v, MONEY_DECIMALS))]


class PortfolioItemCreate(BaseModel):
    card_id: str = Field(
        pattern=CARD_ID_PATTERN,
        max_length=64,
        description="ID картки з каталогу (TCGdex), напр. 'base1-4' — береться з /scan → candidates",
    )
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


class PortfolioItemUpdate(BaseModel):
    """Часткове оновлення: передавай лише поля, які змінюються."""

    quantity: int | None = Field(default=None, ge=1, le=10_000)
    purchase_price: Money | None = None
    condition: Condition | None = None
    grade_company: str | None = Field(default=None, max_length=20)
    grade: str | None = Field(default=None, max_length=10)
    variant: str | None = Field(default=None, max_length=50)


class PortfolioItem(BaseModel):
    id: int
    card_id: str
    name: str
    set_name: str | None = None
    image: str | None = None
    quantity: int
    purchase_price: float | None = None
    condition: Condition
    grade_company: str | None = None
    grade: str | None = None
    variant: str | None = None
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
