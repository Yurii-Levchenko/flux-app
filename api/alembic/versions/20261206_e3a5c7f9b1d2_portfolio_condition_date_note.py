"""Позиції колекції: стан raw-картки, дата отримання, нотатка (усі nullable).

Revision ID: e3a5c7f9b1d2
Revises: a7c9e1b3d5f7
Create Date: 2026-12-06 20:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = 'e3a5c7f9b1d2'
down_revision: Union[str, Sequence[str], None] = 'a7c9e1b3d5f7'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema."""
    op.add_column('portfolio_items', sa.Column('raw_condition', sa.String(length=4), nullable=True))
    op.add_column('portfolio_items', sa.Column('acquired_on', sa.Date(), nullable=True))
    op.add_column('portfolio_items', sa.Column('note', sa.String(length=280), nullable=True))


def downgrade() -> None:
    """Downgrade schema."""
    with op.batch_alter_table('portfolio_items') as batch_op:
        batch_op.drop_column('note')
        batch_op.drop_column('acquired_on')
        batch_op.drop_column('raw_condition')
