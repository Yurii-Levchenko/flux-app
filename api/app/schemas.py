"""Контракт API. Зміни тут = зміни для застосунку, тож оновлюй /docs і попереджай Женю."""
from typing import Literal

from pydantic import BaseModel, Field

Category = Literal["pokemon", "sports", "other"]


class CardReading(BaseModel):
    """Що модель прочитала з фото."""

    category: Category
    name: str = Field(description="Назва картки або ім'я гравця")
    set_name: str | None = Field(default=None, description="Назва сету / серії")
    number: str | None = Field(default=None, description="Номер картки, як надруковано, напр. '4/102'")
    language: str | None = Field(default=None, description="Мова картки, напр. 'en', 'ja'")
    year: int | None = None
    variant: str | None = Field(default=None, description="Holo, reverse holo, 1st edition, parallel тощо")
    is_graded: bool = Field(default=False, description="Картка в слабі грейдера")
    grade_company: str | None = None
    grade: str | None = None
    confidence: float = Field(ge=0, le=1, description="Наскільки модель впевнена, 0–1")


class CatalogCandidate(BaseModel):
    id: str
    name: str
    number: str | None = None
    set_name: str | None = None
    image: str | None = None


class ScanResponse(BaseModel):
    reading: CardReading
    candidates: list[CatalogCandidate] = Field(
        description="Кандидати з каталогу; користувач підтверджує правильний варіант"
    )
    mock: bool = False


class PricePoint(BaseModel):
    source: str = Field(description="Звідки ціна, напр. 'TCGplayer (via TCGdex)'")
    currency: str
    low: float | None = None
    market: float | None = None
    high: float | None = None
    updated: str | None = None
    variant: str | None = None


class PriceResponse(BaseModel):
    card_id: str
    name: str
    set_name: str | None = None
    image: str | None = Field(default=None, description="URL зображення картки (TCGdex)")
    raw: list[PricePoint]
    graded: dict[str, float] | None = Field(
        default=None, description="PSA 9 / PSA 10 тощо, USD. None — джерело ще не підключене"
    )
    notes: list[str] = []


class GradeAdviceRequest(BaseModel):
    raw_price: float = Field(gt=0, description="Ціна картки без грейду, USD")
    psa9_price: float = Field(gt=0)
    psa10_price: float = Field(gt=0)
    p10: float = Field(ge=0, le=1, description="Ймовірність PSA 10 (від користувача або AI-прегрейду)")
    p9: float = Field(ge=0, le=1, description="Ймовірність PSA 9")
    grading_fee: float = Field(ge=0, description="Вартість грейдингу, USD")
    shipping_and_other: float = Field(default=0, ge=0, description="Доставка, страховка тощо, USD")


class GradeAdviceResponse(BaseModel):
    expected_value_graded: float
    expected_profit: float
    roi: float
    recommendation: Literal["grade", "dont_grade", "borderline"]
    explanation: str


# ---------- Портфель ----------

Condition = Literal["raw", "graded"]


class PortfolioItemCreate(BaseModel):
    card_id: str = Field(description="ID картки з каталогу (TCGdex), напр. 'base1-4' — береться з /scan → candidates")
    quantity: int = Field(default=1, ge=1, le=10_000)
    purchase_price: float | None = Field(default=None, ge=0, description="Ціна купівлі за 1 шт., USD")
    condition: Condition = "raw"
    grade_company: str | None = Field(default=None, description="PSA, BGS, CGC… (лише для graded)")
    grade: str | None = Field(default=None, description="Напр. '10', '9.5' (лише для graded)")
    variant: str | None = Field(
        default=None, description="Варіант ціни TCGplayer: holofoil, normal, reverseHolofoil… Порожньо — обираємо автоматично"
    )


class PortfolioItemUpdate(BaseModel):
    """Часткове оновлення: передавай лише поля, які змінюються."""

    quantity: int | None = Field(default=None, ge=1, le=10_000)
    purchase_price: float | None = Field(default=None, ge=0)
    condition: Condition | None = None
    grade_company: str | None = None
    grade: str | None = None
    variant: str | None = None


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
