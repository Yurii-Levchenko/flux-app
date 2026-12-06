"""Акаунт користувача: профіль, експорт і видалення даних (GDPR: доступ, перенесення, видалення)."""

from pydantic import BaseModel, Field


class MeResponse(BaseModel):
    user_id: str
    is_anonymous: bool = Field(description="Вхід без акаунта (Supabase anonymous sign-in)")
    auth_provider: str | None = Field(default=None, description="google, apple, email, anonymous…")
    created_at: str
    portfolio_items: int


class ExportedPortfolioItem(BaseModel):
    card_id: str
    name: str
    set_name: str | None
    quantity: int
    purchase_price: float | None
    condition: str
    grade_company: str | None
    grade: str | None
    variant: str | None
    raw_condition: str | None = None
    acquired_on: str | None = None
    note: str | None = None
    added_at: str


class ExportedScan(BaseModel):
    scanned_at: str
    success: bool
    category: str | None
    name: str | None
    set_name: str | None
    number: str | None
    confidence: float | None


class AccountExport(BaseModel):
    """Усі дані користувача, які зберігає бекенд. Фото карток не зберігаються ніколи."""

    profile: MeResponse
    portfolio: list[ExportedPortfolioItem]
    scans: list[ExportedScan]
    card_marks: list[dict[str, object]] = Field(default=[], description="Вішліст і теги карток")
    saved_sets: list[dict[str, object]] = Field(default=[], description="Збережені сети")
    public_profile: dict[str, str | None] | None = Field(default=None, description="Профіль для друзів та івентів")


class ClaimDeviceResponse(BaseModel):
    moved_items: int = Field(description="Скільки карток перенесено з пристрою в акаунт")
    moved_marks: int = Field(default=0, description="Скільки карток з вішліста й тегів перенесено")
    moved_sets: int = Field(default=0, description="Скільки збережених сетів перенесено")
