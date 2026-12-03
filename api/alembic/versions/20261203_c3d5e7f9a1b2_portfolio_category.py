"""Категорія картки в портфелі: pokemon | onepiece | magic | yugioh | lorcana | sports (ADR-0014).

Наявні позиції — Pokémon (каталог TCGdex), тому server_default 'pokemon'.

Revision ID: c3d5e7f9a1b2
Revises: b2c4d6e8f0a1
Create Date: 2026-12-03 18:00:00
"""

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

revision: str = "c3d5e7f9a1b2"
down_revision: str | Sequence[str] | None = "b2c4d6e8f0a1"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

CATEGORIES = "category IN ('pokemon', 'onepiece', 'magic', 'yugioh', 'lorcana', 'sports')"


def upgrade() -> None:
    # batch — щоб SQLite (локально й у тестах) теж міг додати check-обмеження.
    with op.batch_alter_table("portfolio_items", schema=None) as batch_op:
        batch_op.add_column(sa.Column("category", sa.String(length=16), server_default="pokemon", nullable=False))
        batch_op.create_check_constraint(op.f("ck_portfolio_items_category_valid"), CATEGORIES)


def downgrade() -> None:
    with op.batch_alter_table("portfolio_items", schema=None) as batch_op:
        batch_op.drop_constraint(op.f("ck_portfolio_items_category_valid"), type_="check")
        batch_op.drop_column("category")
