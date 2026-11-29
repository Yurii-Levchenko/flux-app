"""Row Level Security у Postgres (Supabase).

Supabase відкриває схему public через Data API (PostgREST), а anon-ключ є в кожному застосунку.
Таблиця без RLS там читається будь-ким. Вмикаємо RLS без політик = доступ через Data API заборонено.
Бекенд підключається власником таблиць, тому на нього RLS не діє.

Revision ID: e5a1c0b2f3d4
Revises: d07aaba77838
Create Date: 2026-11-29 20:30:00
"""

from collections.abc import Sequence

from alembic import op

revision: str = "e5a1c0b2f3d4"
down_revision: str | Sequence[str] | None = "d07aaba77838"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

TABLES = ("users", "portfolio_items", "scan_logs", "alembic_version")


def upgrade() -> None:
    if op.get_context().dialect.name != "postgresql":
        return  # SQLite (локально й у тестах) не має RLS і Data API
    for table in TABLES:
        op.execute(f"ALTER TABLE {table} ENABLE ROW LEVEL SECURITY")


def downgrade() -> None:
    if op.get_context().dialect.name != "postgresql":
        return
    for table in TABLES:
        op.execute(f"ALTER TABLE {table} DISABLE ROW LEVEL SECURITY")
