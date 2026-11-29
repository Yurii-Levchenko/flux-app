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
