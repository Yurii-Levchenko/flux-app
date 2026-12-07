"""«Чи варто грейдити»."""

from typing import Literal

from pydantic import BaseModel, Field

from app.schemas.catalog import DEFAULT_CATEGORY, TcgCategory
from app.schemas.portfolio import CARD_ID_PATTERN

PriceField = Literal["raw_price", "psa9_price", "psa10_price"]
CardCondition = Literal["mint", "near_mint", "worn"]


class GradeAdviceRequest(BaseModel):
    card_id: str | None = Field(
        default=None,
        pattern=CARD_ID_PATTERN,
        max_length=64,
        description="ID картки з каталогу. Ціни, яких немає в запиті, беремо з джерел категорії",
    )
    category: TcgCategory = Field(default=DEFAULT_CATEGORY, description="Каталог картки card_id")
    raw_price: float | None = Field(default=None, gt=0, description="Ціна без грейду, USD. Має пріоритет над джерелом")
    psa9_price: float | None = Field(default=None, gt=0, description="Ціна PSA 9, USD. Має пріоритет над джерелом")
    psa10_price: float | None = Field(default=None, gt=0, description="Ціна PSA 10, USD. Має пріоритет над джерелом")
    p10: float | None = Field(
        default=None, ge=0, le=1, description="Ймовірність PSA 10. Разом із p9 має пріоритет над condition"
    )
    p9: float | None = Field(default=None, ge=0, le=1, description="Ймовірність PSA 9")
    condition: CardCondition = Field(
        default="near_mint", description="Стан картки — задає p10 / p9, якщо їх не передали"
    )
    grading_fee: float | None = Field(
        default=None, ge=0, description="Вартість грейдингу, USD. Немає — тариф PSA за ціною PSA 10"
    )
    shipping_and_other: float | None = Field(
        default=None,
        ge=0,
        description="Доставка, страховка тощо, USD. Немає — оцінка $30 при автотарифі або 0 при ручному grading_fee",
    )


class GradeAdviceResponse(BaseModel):
    expected_value_graded: float
    expected_profit: float
    roi: float
    recommendation: Literal["grade", "dont_grade", "borderline"]
    explanation: str
    raw_price: float | None = Field(default=None, description="Ціни, за якими рахували, USD")
    psa9_price: float | None = None
    psa10_price: float | None = None
    price_sources: dict[PriceField, str] = Field(
        default_factory=dict, description="Звідки кожна ціна: 'user' — від користувача, інакше назва джерела"
    )
    grading_fee: float | None = Field(default=None, description="Вартість грейдингу, з якою рахували, USD")
    service_level: str | None = Field(default=None, description="Тариф PSA, якщо fee обрали автоматично")
    shipping_and_other: float | None = Field(default=None, description="Доставка й інше, з якими рахували, USD")
    p10: float | None = Field(default=None, description="Ймовірності, з якими рахували")
    p9: float | None = None
    condition: CardCondition | None = Field(default=None, description="Стан, з якого взяли ймовірності")
    notes: list[str] = []
