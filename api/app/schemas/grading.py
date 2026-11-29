"""«Чи варто грейдити»."""

from typing import Literal

from pydantic import BaseModel, Field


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
