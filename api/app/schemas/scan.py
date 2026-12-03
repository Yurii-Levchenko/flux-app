"""Скан: що прочитала модель і кандидати з каталогу."""

from typing import Literal

from pydantic import BaseModel, Field

Category = Literal["pokemon", "sports", "other"]


class CardReading(BaseModel):
    """Що модель прочитала з фото."""

    category: Category
    name: str = Field(description="Назва картки або ім'я гравця")
    set_name: str | None = Field(default=None, description="Назва сету / серії")
    number: str | None = Field(default=None, description="Номер картки, як надруковано, напр. '4/102'")
    hp: int | None = Field(default=None, description="HP, надруковане вгорі праворуч (Pokémon)")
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
    scans_left: int | None = Field(
        default=None, description="Скільки безкоштовних сканів лишилося цього місяця; None — без ліміту"
    )
