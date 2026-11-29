"""Ціни картки."""

from pydantic import BaseModel, Field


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
