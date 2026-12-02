"""Збережені сети («Збережені» → Сети). RLS у Postgres, як для інших таблиць.

Revision ID: b2c4d6e8f0a1
Revises: a1d3e5f7b9c0
Create Date: 2026-12-02 22:30:00
"""

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

revision: str = "b2c4d6e8f0a1"
down_revision: str | Sequence[str] | None = "a1d3e5f7b9c0"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "saved_sets",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("user_id", sa.String(length=64), nullable=False),
        sa.Column("lang", sa.String(length=2), nullable=False),
        sa.Column("set_id", sa.String(length=64), nullable=False),
        sa.Column("name", sa.String(length=200), nullable=False),
        sa.Column("logo", sa.String(length=500), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], name=op.f("fk_saved_sets_user_id_users"), ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_saved_sets")),
        sa.UniqueConstraint("user_id", "lang", "set_id", name="uq_saved_sets_user_lang_set"),
    )
    with op.batch_alter_table("saved_sets", schema=None) as batch_op:
        batch_op.create_index(batch_op.f("ix_saved_sets_user_id"), ["user_id"], unique=False)
    if op.get_context().dialect.name == "postgresql":
        op.execute("ALTER TABLE saved_sets ENABLE ROW LEVEL SECURITY")


def downgrade() -> None:
    with op.batch_alter_table("saved_sets", schema=None) as batch_op:
        batch_op.drop_index(batch_op.f("ix_saved_sets_user_id"))
    op.drop_table("saved_sets")
