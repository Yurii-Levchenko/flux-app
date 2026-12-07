"""Збережені картки й теги з грою (category): Collection → Saved фільтрує їх тими самими чипами ігор, що й колекцію.
Наявні позначки вважаємо Pokémon: гру раніше не зберігали, а майже всі вони — Pokémon.

Revision ID: b4d6f8a0c2e4
Revises: e3a5c7f9b1d2
Create Date: 2026-12-07 12:00:00
"""

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

revision: str = "b4d6f8a0c2e4"
down_revision: str | Sequence[str] | None = "e3a5c7f9b1d2"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

CATEGORIES = "'pokemon', 'onepiece', 'magic', 'yugioh', 'lorcana', 'sports'"


def upgrade() -> None:
    with op.batch_alter_table("card_marks", schema=None) as batch_op:
        batch_op.add_column(sa.Column("category", sa.String(length=16), server_default="pokemon", nullable=False))
        batch_op.create_check_constraint(op.f("ck_card_marks_category_valid"), f"category IN ({CATEGORIES})")


def downgrade() -> None:
    op.execute("DELETE FROM card_marks WHERE category <> 'pokemon'")
    with op.batch_alter_table("card_marks", schema=None) as batch_op:
        batch_op.drop_constraint(op.f("ck_card_marks_category_valid"), type_="check")
        batch_op.drop_column("category")
