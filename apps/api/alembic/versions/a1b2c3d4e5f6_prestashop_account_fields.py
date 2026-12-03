"""prestashop account fields

Revision ID: a1b2c3d4e5f6
Revises: 31b0c56d148f
Create Date: 2026-12-02 21:10:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "a1b2c3d4e5f6"
down_revision: Union[str, Sequence[str], None] = "31b0c56d148f"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    if "accounts" not in inspector.get_table_names():
        return
    cols = {c["name"] for c in inspector.get_columns("accounts")}
    with op.batch_alter_table("accounts", schema=None) as batch_op:
        if "prestashop_customer_id" not in cols:
            batch_op.add_column(
                sa.Column("prestashop_customer_id", sa.String(length=64), nullable=True)
            )
            batch_op.create_index(
                batch_op.f("ix_accounts_prestashop_customer_id"),
                ["prestashop_customer_id"],
                unique=True,
            )
        if "prestashop_group_ids" not in cols:
            batch_op.add_column(
                sa.Column("prestashop_group_ids", sa.String(length=256), nullable=True)
            )


def downgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    if "accounts" not in inspector.get_table_names():
        return
    cols = {c["name"] for c in inspector.get_columns("accounts")}
    with op.batch_alter_table("accounts", schema=None) as batch_op:
        if "prestashop_customer_id" in cols:
            batch_op.drop_index(batch_op.f("ix_accounts_prestashop_customer_id"))
            batch_op.drop_column("prestashop_customer_id")
        if "prestashop_group_ids" in cols:
            batch_op.drop_column("prestashop_group_ids")
