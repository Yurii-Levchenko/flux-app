"""ORM-моделі. Змінив модель — створи міграцію: `alembic revision --autogenerate -m "що змінено"`."""

from datetime import UTC, datetime

from sqlalchemy import (
    JSON,
    Boolean,
    CheckConstraint,
    DateTime,
    Float,
    ForeignKey,
    Index,
    Integer,
    Numeric,
    String,
    false,
    func,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base


def _now() -> datetime:
    return datetime.now(UTC)


# Гроші зберігаємо як Numeric (без похибок float), а в Python віддаємо float.
Money = Numeric(12, 2, asdecimal=False)


class User(Base):
    """Користувач = `sub` з токена Supabase (UUID). Мінімізація даних: email, ім'я, фото не зберігаємо —
    вони живуть лише в Supabase Auth. Тут тільки те, без чого бекенд не працює."""

    __tablename__ = "users"

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    is_anonymous: Mapped[bool] = mapped_column(Boolean, default=False, server_default=false())
    auth_provider: Mapped[str | None] = mapped_column(String(30))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_now, server_default=func.now())
    last_seen_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_now, server_default=func.now())

    # Не колонка: позначка «щойно створений» для аналітики першого входу.
    is_new = False

    portfolio_items: Mapped[list["PortfolioItem"]] = relationship(
        back_populates="user", cascade="all, delete-orphan", passive_deletes=True
    )


class PortfolioItem(Base):
    __tablename__ = "portfolio_items"
    __table_args__ = (
        CheckConstraint("quantity >= 1", name="quantity_positive"),
        CheckConstraint("condition IN ('raw', 'graded')", name="condition_valid"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    user_id: Mapped[str] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    card_id: Mapped[str] = mapped_column(String(64))
    name: Mapped[str] = mapped_column(String(200))
    set_name: Mapped[str | None] = mapped_column(String(200))
    image: Mapped[str | None] = mapped_column(String(500))
    quantity: Mapped[int] = mapped_column(Integer, default=1)
    purchase_price: Mapped[float | None] = mapped_column(Money)
    condition: Mapped[str] = mapped_column(String(10), default="raw")
    grade_company: Mapped[str | None] = mapped_column(String(20))
    grade: Mapped[str | None] = mapped_column(String(10))
    variant: Mapped[str | None] = mapped_column(String(50))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_now, server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=_now, server_default=func.now(), onupdate=_now
    )

    user: Mapped[User] = relationship(back_populates="portfolio_items")


class ScanLog(Base):
    """Кожен виклик /scan: для юніт-економіки (вартість скану) і ліміту безкоштовних сканів."""

    __tablename__ = "scan_logs"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    user_id: Mapped[str | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"), index=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=_now, server_default=func.now(), index=True
    )
    mock: Mapped[bool] = mapped_column(Boolean, default=False)
    success: Mapped[bool] = mapped_column(Boolean, default=True)
    error: Mapped[str | None] = mapped_column(String(300))
    category: Mapped[str | None] = mapped_column(String(20))
    name: Mapped[str | None] = mapped_column(String(200))
    set_name: Mapped[str | None] = mapped_column(String(200))
    number: Mapped[str | None] = mapped_column(String(30))
    confidence: Mapped[float | None] = mapped_column(Float)
    top_candidate_id: Mapped[str | None] = mapped_column(String(64))
    model: Mapped[str | None] = mapped_column(String(60))
    input_tokens: Mapped[int | None] = mapped_column(Integer)
    output_tokens: Mapped[int | None] = mapped_column(Integer)
    cost_usd: Mapped[float | None] = mapped_column(Numeric(10, 6, asdecimal=False))
    duration_ms: Mapped[int | None] = mapped_column(Integer)


class ActivityEvent(Base):
    """Продуктова подія (воронка: вхід → скан → портфель). Без особистих даних у `props`.
    При видаленні акаунта події знеособлюються (user_id = NULL) — агрегати лишаються."""

    __tablename__ = "activity_events"
    __table_args__ = (Index("ix_activity_events_name_created_at", "name", "created_at"),)

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    user_id: Mapped[str | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"), index=True)
    name: Mapped[str] = mapped_column(String(50))
    props: Mapped[dict[str, object] | None] = mapped_column(JSON)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_now, server_default=func.now())
