"""Постійний кеш відповідей зовнішніх джерел (cache_entries). Без даних користувачів.

Revision ID: a7c9e1b3d5f7
Revises: d1f3a5c7e9b2
Create Date: 2026-12-06 00:10:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = 'a7c9e1b3d5f7'
down_revision: Union[str, Sequence[str], None] = 'd1f3a5c7e9b2'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema."""
    op.create_table('cache_entries',
    sa.Column('namespace', sa.String(length=48), nullable=False),
    sa.Column('key', sa.String(length=200), nullable=False),
    sa.Column('value', sa.Text(), nullable=False),
    sa.Column('fetched_at', sa.DateTime(timezone=True), nullable=False),
    sa.PrimaryKeyConstraint('namespace', 'key', name=op.f('pk_cache_entries'))
    )
    if op.get_context().dialect.name == "postgresql":
        op.execute("ALTER TABLE cache_entries ENABLE ROW LEVEL SECURITY")


def downgrade() -> None:
    """Downgrade schema."""
    op.drop_table('cache_entries')
