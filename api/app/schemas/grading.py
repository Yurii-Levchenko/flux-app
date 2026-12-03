"""«Чи варто грейдити»."""

from typing import Literal

from pydantic import BaseModel, Field

from app.schemas.catalog import DEFAULT_CATEGORY, TcgCategory
from app.schemas.portfolio import CARD_ID_PATTERN

PriceField = Literal["raw_price", "psa9_price", "psa10_price"]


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
    raw_price: float | None = Field(default=None, description="Ціни, за якими рахували, USD")
    psa9_price: float | None = None
    psa10_price: float | None = None
    price_sources: dict[PriceField, str] = Field(
        default_factory=dict, description="Звідки кожна ціна: 'user' — від користувача, інакше назва джерела"
    )
    notes: list[str] = []
