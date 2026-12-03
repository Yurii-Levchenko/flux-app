"""Збережені сети для всіх категорій (ADR-0014): колонка category, set_id до 128 символів (ID сетів JustTCG довгі),
унікальність — у межах категорії.

Revision ID: d4e6f8a0b2c3
Revises: c3d5e7f9a1b2
Create Date: 2026-12-03 21:00:00
"""

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

revision: str = "d4e6f8a0b2c3"
down_revision: str | Sequence[str] | None = "c3d5e7f9a1b2"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

CATEGORIES = "'pokemon', 'onepiece', 'magic', 'yugioh', 'lorcana', 'sports'"


def upgrade() -> None:
    with op.batch_alter_table("saved_sets", schema=None) as batch_op:
        batch_op.add_column(sa.Column("category", sa.String(length=16), server_default="pokemon", nullable=False))
        batch_op.alter_column("set_id", existing_type=sa.String(length=64), type_=sa.String(length=128))
        batch_op.drop_constraint("uq_saved_sets_user_lang_set", type_="unique")
        batch_op.create_unique_constraint("uq_saved_sets_user_category_lang_set", ["user_id", "category", "lang", "set_id"])
        batch_op.create_check_constraint(op.f("ck_saved_sets_category_valid"), f"category IN ({CATEGORIES})")


def downgrade() -> None:
    op.execute("DELETE FROM saved_sets WHERE category <> 'pokemon'")
    with op.batch_alter_table("saved_sets", schema=None) as batch_op:
        batch_op.drop_constraint(op.f("ck_saved_sets_category_valid"), type_="check")
        batch_op.drop_constraint("uq_saved_sets_user_category_lang_set", type_="unique")
        batch_op.create_unique_constraint("uq_saved_sets_user_lang_set", ["user_id", "lang", "set_id"])
        batch_op.alter_column("set_id", existing_type=sa.String(length=128), type_=sa.String(length=64))
        batch_op.drop_column("category")
