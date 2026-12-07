"""Фото груп: chat_avatars (JPEG 256 × 256) і chats.avatar_token — випадковий токен у публічній адресі картинки.

Revision ID: c5e7a9b1d3f5
Revises: b4d6f8a0c2e4
Create Date: 2026-12-07 13:00:00
"""

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

revision: str = "c5e7a9b1d3f5"
down_revision: str | Sequence[str] | None = "b4d6f8a0c2e4"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "chat_avatars",
        sa.Column("chat_id", sa.Integer(), nullable=False),
        sa.Column("token", sa.String(length=32), nullable=False),
        sa.Column("data", sa.LargeBinary(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.ForeignKeyConstraint(["chat_id"], ["chats.id"], name=op.f("fk_chat_avatars_chat_id_chats"), ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("chat_id", name=op.f("pk_chat_avatars")),
        sa.UniqueConstraint("token", name=op.f("uq_chat_avatars_token")),
    )
    with op.batch_alter_table("chats", schema=None) as batch_op:
        batch_op.add_column(sa.Column("avatar_token", sa.String(length=32), nullable=True))
        batch_op.create_unique_constraint(batch_op.f("uq_chats_avatar_token"), ["avatar_token"])
    if op.get_context().dialect.name == "postgresql":
        op.execute("ALTER TABLE chat_avatars ENABLE ROW LEVEL SECURITY")


def downgrade() -> None:
    with op.batch_alter_table("chats", schema=None) as batch_op:
        batch_op.drop_constraint(batch_op.f("uq_chats_avatar_token"), type_="unique")
        batch_op.drop_column("avatar_token")
    op.drop_table("chat_avatars")
