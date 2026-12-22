"""Customers, suppliers, sales, purchases, expenses and payments."""

from datetime import date, datetime
from decimal import Decimal

from sqlalchemy import Boolean, CheckConstraint, Date, DateTime, ForeignKey, Index, Integer, String, Text, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.extensions import db
from app.models.base import (MONEY, PAYMENT_METHODS, PURCHASE_STATUSES, QTY, SALE_STATUSES, TenantMixin,
                             TimestampMixin, in_list, tenant_fk, utcnow)


class Customer(TenantMixin, TimestampMixin, db.Model):
    __tablename__ = "customers"

    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(120), nullable=False, index=True)
    phone: Mapped[str | None] = mapped_column(String(30))
    email: Mapped[str | None] = mapped_column(String(254))
    address: Mapped[str | None] = mapped_column(String(255))
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)

    __table_args__ = (UniqueConstraint("business_id", "id", name="uq_customer_business_id"),)


class Supplier(TenantMixin, TimestampMixin, db.Model):
    __tablename__ = "suppliers"

    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(120), nullable=False, index=True)
    contact_person: Mapped[str | None] = mapped_column(String(120))
    phone: Mapped[str | None] = mapped_column(String(30))
    email: Mapped[str | None] = mapped_column(String(254))
    address: Mapped[str | None] = mapped_column(String(255))
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)

    __table_args__ = (UniqueConstraint("business_id", "id", name="uq_supplier_business_id"),)


class Sale(TenantMixin, db.Model):
    __tablename__ = "sales"

    id: Mapped[int] = mapped_column(primary_key=True)
    receipt_no: Mapped[str] = mapped_column(String(30), nullable=False)
    customer_id: Mapped[int | None] = mapped_column(Integer)
    cashier_id: Mapped[int] = mapped_column(ForeignKey("users.id"), nullable=False)
    status: Mapped[str] = mapped_column(String(20), nullable=False, default="completed")
    subtotal: Mapped[Decimal] = mapped_column(MONEY, nullable=False)  # before discount and tax
    discount_total: Mapped[Decimal] = mapped_column(MONEY, nullable=False, default=Decimal("0.00"))
    tax_total: Mapped[Decimal] = mapped_column(MONEY, nullable=False, default=Decimal("0.00"))
    total: Mapped[Decimal] = mapped_column(MONEY, nullable=False)
    amount_paid: Mapped[Decimal] = mapped_column(MONEY, nullable=False, default=Decimal("0.00"))
    refunded_total: Mapped[Decimal] = mapped_column(MONEY, nullable=False, default=Decimal("0.00"))
    note: Mapped[str | None] = mapped_column(String(255))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False, index=True)

    items = relationship("SaleItem", back_populates="sale", cascade="all, delete-orphan")

    __table_args__ = (
        UniqueConstraint("business_id", "receipt_no", name="uq_sale_business_receipt"),
        UniqueConstraint("business_id", "id", name="uq_sale_business_id"),
        tenant_fk("customers", "customer_id", "fk_sale_customer_tenant"),
        in_list("status", SALE_STATUSES, "ck_sale_status"),
        CheckConstraint("total = subtotal - discount_total + tax_total", name="ck_sale_total_consistent"),
        CheckConstraint("subtotal >= 0 AND discount_total >= 0 AND tax_total >= 0 AND amount_paid >= 0", name="ck_sale_nonneg"),
        CheckConstraint("refunded_total >= 0 AND refunded_total <= total", name="ck_sale_refund_range"),
        Index("ix_sale_business_created", "business_id", "created_at"),
    )


class SaleItem(TenantMixin, db.Model):
    __tablename__ = "sale_items"

    id: Mapped[int] = mapped_column(primary_key=True)
    sale_id: Mapped[int] = mapped_column(Integer, nullable=False, index=True)
    product_id: Mapped[int] = mapped_column(Integer, nullable=False)
    product_name: Mapped[str] = mapped_column(String(160), nullable=False)  # snapshot at sale time
    quantity: Mapped[Decimal] = mapped_column(QTY, nullable=False)
    unit_price: Mapped[Decimal] = mapped_column(MONEY, nullable=False)
    unit_cost: Mapped[Decimal] = mapped_column(MONEY, nullable=False)  # purchase price at sale time (for profit)
    discount: Mapped[Decimal] = mapped_column(MONEY, nullable=False, default=Decimal("0.00"))
    tax: Mapped[Decimal] = mapped_column(MONEY, nullable=False, default=Decimal("0.00"))
    line_total: Mapped[Decimal] = mapped_column(MONEY, nullable=False)
    returned_quantity: Mapped[Decimal] = mapped_column(QTY, nullable=False, default=Decimal("0"))

    sale = relationship("Sale", back_populates="items")

    __table_args__ = (
        tenant_fk("sales", "sale_id", "fk_saleitem_sale_tenant"),
        tenant_fk("products", "product_id", "fk_saleitem_product_tenant"),
        CheckConstraint("quantity > 0", name="ck_saleitem_qty_positive"),
        CheckConstraint("returned_quantity >= 0 AND returned_quantity <= quantity", name="ck_saleitem_return_range"),
        CheckConstraint("unit_price >= 0 AND unit_cost >= 0 AND discount >= 0 AND tax >= 0", name="ck_saleitem_nonneg"),
    )


class Purchase(TenantMixin, db.Model):
    __tablename__ = "purchases"

    id: Mapped[int] = mapped_column(primary_key=True)
    number: Mapped[str] = mapped_column(String(30), nullable=False)
    supplier_id: Mapped[int] = mapped_column(Integer, nullable=False)
    status: Mapped[str] = mapped_column(String(20), nullable=False, default="draft")
    invoice_ref: Mapped[str | None] = mapped_column(String(60))  # the supplier's own invoice number
    total: Mapped[Decimal] = mapped_column(MONEY, nullable=False, default=Decimal("0.00"))
    amount_paid: Mapped[Decimal] = mapped_column(MONEY, nullable=False, default=Decimal("0.00"))
    created_by: Mapped[int] = mapped_column(ForeignKey("users.id"), nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False, index=True)
    received_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))

    items = relationship("PurchaseItem", back_populates="purchase", cascade="all, delete-orphan")

    __table_args__ = (
        UniqueConstraint("business_id", "number", name="uq_purchase_business_number"),
        UniqueConstraint("business_id", "id", name="uq_purchase_business_id"),
        tenant_fk("suppliers", "supplier_id", "fk_purchase_supplier_tenant"),
        in_list("status", PURCHASE_STATUSES, "ck_purchase_status"),
        CheckConstraint("total >= 0 AND amount_paid >= 0", name="ck_purchase_nonneg"),
    )


class PurchaseItem(TenantMixin, db.Model):
    __tablename__ = "purchase_items"

    id: Mapped[int] = mapped_column(primary_key=True)
    purchase_id: Mapped[int] = mapped_column(Integer, nullable=False, index=True)
    product_id: Mapped[int] = mapped_column(Integer, nullable=False)
    quantity: Mapped[Decimal] = mapped_column(QTY, nullable=False)
    unit_cost: Mapped[Decimal] = mapped_column(MONEY, nullable=False)
    line_total: Mapped[Decimal] = mapped_column(MONEY, nullable=False)

    purchase = relationship("Purchase", back_populates="items")

    __table_args__ = (
        tenant_fk("purchases", "purchase_id", "fk_purchaseitem_purchase_tenant"),
        tenant_fk("products", "product_id", "fk_purchaseitem_product_tenant"),
        CheckConstraint("quantity > 0 AND unit_cost >= 0 AND line_total >= 0", name="ck_purchaseitem_values"),
    )


class Expense(TenantMixin, TimestampMixin, db.Model):
    __tablename__ = "expenses"

    id: Mapped[int] = mapped_column(primary_key=True)
    category: Mapped[str] = mapped_column(String(60), nullable=False)  # rent, utilities, salaries, ...
    description: Mapped[str | None] = mapped_column(Text)
    amount: Mapped[Decimal] = mapped_column(MONEY, nullable=False)
    expense_date: Mapped[date] = mapped_column(Date, nullable=False)
    created_by: Mapped[int] = mapped_column(ForeignKey("users.id"), nullable=False)

    __table_args__ = (
        CheckConstraint("amount > 0", name="ck_expense_positive"),
        Index("ix_expense_business_date", "business_id", "expense_date"),
    )


class Payment(TenantMixin, db.Model):
    """Money received (against a sale) or paid out (refund, supplier payment).

    Payments are *recorded*: card and bank-transfer amounts are entered by staff.
    ShopPilot has no payment processor and never stores card numbers.
    """

    __tablename__ = "payments"

    id: Mapped[int] = mapped_column(primary_key=True)
    direction: Mapped[str] = mapped_column(String(3), nullable=False)  # "in" or "out"
    method: Mapped[str] = mapped_column(String(20), nullable=False)
    amount: Mapped[Decimal] = mapped_column(MONEY, nullable=False)
    sale_id: Mapped[int | None] = mapped_column(Integer, index=True)
    purchase_id: Mapped[int | None] = mapped_column(Integer, index=True)
    reference: Mapped[str | None] = mapped_column(String(80))
    created_by: Mapped[int] = mapped_column(ForeignKey("users.id"), nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False, index=True)

    __table_args__ = (
        tenant_fk("sales", "sale_id", "fk_payment_sale_tenant"),
        tenant_fk("purchases", "purchase_id", "fk_payment_purchase_tenant"),
        in_list("direction", ("in", "out"), "ck_payment_direction"),
        in_list("method", PAYMENT_METHODS, "ck_payment_method"),
        CheckConstraint("amount > 0", name="ck_payment_positive"),
        CheckConstraint("NOT (sale_id IS NOT NULL AND purchase_id IS NOT NULL)", name="ck_payment_one_parent"),
    )


class Notification(TenantMixin, db.Model):
    __tablename__ = "notifications"

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), nullable=False, index=True)
    kind: Mapped[str] = mapped_column(String(20), nullable=False)
    title: Mapped[str] = mapped_column(String(160), nullable=False)
    body: Mapped[str | None] = mapped_column(String(500))
    is_read: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)

    __table_args__ = (
        in_list("kind", ("low_stock", "sale", "purchase", "announcement", "system"), "ck_notification_kind"),
        Index("ix_notification_user_unread", "user_id", "is_read"),
    )
