"""Products, categories, inventory and the stock movement ledger."""

from datetime import datetime
from decimal import Decimal

from sqlalchemy import Boolean, CheckConstraint, DateTime, ForeignKey, Index, Integer, Numeric, String, Text, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.extensions import db
from app.models.base import MONEY, MOVEMENT_TYPES, QTY, TenantMixin, TimestampMixin, in_list, tenant_fk, utcnow


class Category(TenantMixin, TimestampMixin, db.Model):
    __tablename__ = "categories"

    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(80), nullable=False)

    __table_args__ = (
        UniqueConstraint("business_id", "name", name="uq_category_business_name"),
        UniqueConstraint("business_id", "id", name="uq_category_business_id"),
    )


class Product(TenantMixin, TimestampMixin, db.Model):
    __tablename__ = "products"

    id: Mapped[int] = mapped_column(primary_key=True)
    category_id: Mapped[int | None] = mapped_column(Integer)
    sku: Mapped[str] = mapped_column(String(64), nullable=False)
    barcode: Mapped[str | None] = mapped_column(String(64))
    name: Mapped[str] = mapped_column(String(160), nullable=False, index=True)
    description: Mapped[str | None] = mapped_column(Text)
    image_path: Mapped[str | None] = mapped_column(String(255))
    purchase_price: Mapped[Decimal] = mapped_column(MONEY, nullable=False, default=Decimal("0.00"))
    selling_price: Mapped[Decimal] = mapped_column(MONEY, nullable=False, default=Decimal("0.00"))
    tax_rate: Mapped[Decimal | None] = mapped_column(Numeric(5, 2))  # null = use the business default
    reorder_level: Mapped[Decimal] = mapped_column(QTY, nullable=False, default=Decimal("0"))
    is_archived: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)  # archive, never hard-delete

    category = relationship("Category")
    inventory = relationship("Inventory", uselist=False, back_populates="product")

    __table_args__ = (
        UniqueConstraint("business_id", "sku", name="uq_product_business_sku"),
        UniqueConstraint("business_id", "barcode", name="uq_product_business_barcode"),
        UniqueConstraint("business_id", "id", name="uq_product_business_id"),
        tenant_fk("categories", "category_id", "fk_product_category_tenant"),
        CheckConstraint("purchase_price >= 0 AND selling_price >= 0", name="ck_product_prices_nonneg"),
        CheckConstraint("reorder_level >= 0", name="ck_product_reorder_nonneg"),
    )


class Inventory(TenantMixin, db.Model):
    """Current stock level: exactly one row per product. Changed only through stock movements."""

    __tablename__ = "inventory"

    id: Mapped[int] = mapped_column(primary_key=True)
    product_id: Mapped[int] = mapped_column(Integer, nullable=False, unique=True)
    quantity: Mapped[Decimal] = mapped_column(QTY, nullable=False, default=Decimal("0"))
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False)

    product = relationship("Product", back_populates="inventory")

    # Negative stock is only possible when the business has allow_negative_stock enabled;
    # the stock service enforces that rule inside the transaction.
    __table_args__ = (tenant_fk("products", "product_id", "fk_inventory_product_tenant"),)


class StockMovement(TenantMixin, db.Model):
    """Immutable ledger: every change to inventory.quantity writes one row here."""

    __tablename__ = "stock_movements"

    id: Mapped[int] = mapped_column(primary_key=True)
    product_id: Mapped[int] = mapped_column(Integer, nullable=False)
    movement_type: Mapped[str] = mapped_column(String(20), nullable=False)
    quantity_change: Mapped[Decimal] = mapped_column(QTY, nullable=False)
    quantity_after: Mapped[Decimal] = mapped_column(QTY, nullable=False)
    unit_cost: Mapped[Decimal | None] = mapped_column(MONEY)
    reference_type: Mapped[str | None] = mapped_column(String(30))  # "sale", "purchase", ...
    reference_id: Mapped[int | None] = mapped_column(Integer)
    note: Mapped[str | None] = mapped_column(String(255))
    created_by: Mapped[int | None] = mapped_column(ForeignKey("users.id"))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)

    __table_args__ = (
        tenant_fk("products", "product_id", "fk_movement_product_tenant"),
        in_list("movement_type", MOVEMENT_TYPES, "ck_movement_type"),
        CheckConstraint("quantity_change <> 0", name="ck_movement_nonzero"),
        Index("ix_movement_product_created", "business_id", "product_id", "created_at"),
    )
