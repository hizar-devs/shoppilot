"""Shared column types, mixins and constants."""

from datetime import UTC, datetime
from decimal import Decimal

from sqlalchemy import CheckConstraint, DateTime, ForeignKey, ForeignKeyConstraint, Integer, Numeric, UniqueConstraint
from sqlalchemy.orm import Mapped, declared_attr, mapped_column

from app.extensions import db

# Money is always Numeric + Decimal, never float. Quantities allow weights (3 decimals).
MONEY = Numeric(14, 2)
QTY = Numeric(14, 3)
ZERO = Decimal("0.00")

ROLE_KEYS = ("owner", "manager", "cashier", "inventory_manager")
SALE_STATUSES = ("completed", "partially_refunded", "refunded", "void")
PURCHASE_STATUSES = ("draft", "ordered", "received", "cancelled")
PAYMENT_METHODS = ("cash", "card_manual", "bank_transfer", "other")
MOVEMENT_TYPES = ("purchase", "sale", "return", "adjustment", "opening")
NOTIFICATION_KINDS = ("low_stock", "sale", "purchase", "announcement", "system")


def utcnow() -> datetime:
    return datetime.now(UTC)


def in_list(column: str, values: tuple[str, ...], name: str) -> CheckConstraint:
    allowed = ", ".join(f"'{v}'" for v in values)
    return CheckConstraint(f"{column} IN ({allowed})", name=name)


def tenant_fk(parent_table: str, column: str, name: str) -> ForeignKeyConstraint:
    """Composite FK (business_id, <column>) -> parent (business_id, id).

    It makes it impossible for a row of business A to reference a row of business B,
    even if application code has a bug.
    """
    return ForeignKeyConstraint(
        ["business_id", column], [f"{parent_table}.business_id", f"{parent_table}.id"], name=name
    )


def tenant_unique() -> UniqueConstraint:
    """Lets child tables reference (business_id, id)."""
    return UniqueConstraint("business_id", "id", name=None)


class TimestampMixin:
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False)


class TenantMixin:
    """Every business-owned table carries a NOT NULL, indexed business_id."""

    @declared_attr
    def business_id(cls) -> Mapped[int]:
        return mapped_column(Integer, ForeignKey("businesses.id"), nullable=False, index=True)


__all__ = ["db"]
