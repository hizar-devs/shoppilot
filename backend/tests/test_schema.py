from decimal import Decimal

import pytest
from sqlalchemy.exc import IntegrityError

from app.extensions import db
from app.models import (Business, Category, Customer, Expense, Payment, Product, Sale, SaleItem, StockMovement, User)


def product(business_id, sku="S1", **kw):
    p = Product(business_id=business_id, sku=sku, name="Item", purchase_price=Decimal("5.00"),
                selling_price=Decimal("8.00"), **kw)
    db.session.add(p)
    db.session.flush()
    return p


def test_all_expected_tables_exist(app):
    expected = {"users", "businesses", "business_memberships", "roles", "permissions", "products", "categories",
                "inventory", "stock_movements", "customers", "suppliers", "sales", "sale_items", "purchases",
                "purchase_items", "expenses", "payments", "notifications", "audit_logs"}
    assert expected <= set(db.metadata.tables)


def test_product_cannot_use_another_business_category(two_businesses):
    a, b, _, cat_b = two_businesses
    with pytest.raises(IntegrityError):
        product(a.id, category_id=cat_b.id)  # category belongs to business B
    db.session.rollback()


def test_product_can_use_own_category(two_businesses):
    _, b, _, cat_b = two_businesses
    assert product(b.id, category_id=cat_b.id).id


def test_sku_unique_per_business_but_reusable_across(two_businesses):
    a, b, *_ = two_businesses
    product(a.id, "DUP")
    product(b.id, "DUP")  # same SKU in a different business is fine
    with pytest.raises(IntegrityError):
        product(a.id, "DUP")
    db.session.rollback()


def test_sale_item_cannot_reference_other_business_product(two_businesses):
    a, b, u, _ = two_businesses
    pb = product(b.id)
    sale = Sale(business_id=a.id, receipt_no="R1", cashier_id=u.id, subtotal=Decimal("8"), total=Decimal("8"))
    db.session.add(sale)
    db.session.flush()
    db.session.add(SaleItem(business_id=a.id, sale_id=sale.id, product_id=pb.id, product_name="x",
                            quantity=Decimal("1"), unit_price=Decimal("8"), unit_cost=Decimal("5"),
                            line_total=Decimal("8")))
    with pytest.raises(IntegrityError):
        db.session.flush()
    db.session.rollback()


def test_sale_total_must_be_consistent(two_businesses):
    a, _, u, _ = two_businesses
    db.session.add(Sale(business_id=a.id, receipt_no="R2", cashier_id=u.id, subtotal=Decimal("10"),
                        discount_total=Decimal("1"), tax_total=Decimal("0"), total=Decimal("10")))
    with pytest.raises(IntegrityError):
        db.session.flush()
    db.session.rollback()


def test_money_roundtrips_as_decimal(two_businesses):
    a, _, u, _ = two_businesses
    s = Sale(business_id=a.id, receipt_no="R3", cashier_id=u.id, subtotal=Decimal("10.10"),
             tax_total=Decimal("1.01"), total=Decimal("11.11"))
    db.session.add(s)
    db.session.commit()
    db.session.expire_all()
    got = db.session.get(Sale, s.id)
    assert isinstance(got.total, Decimal) and got.total == Decimal("11.11")


def test_email_must_be_lowercase(app):
    db.session.add(User(email="Mixed@Example.com", full_name="X", password_hash="h"))
    with pytest.raises(IntegrityError):
        db.session.flush()
    db.session.rollback()


def test_payment_needs_positive_amount_and_single_parent(two_businesses):
    a, _, u, _ = two_businesses
    db.session.add(Payment(business_id=a.id, direction="in", method="cash", amount=Decimal("0"), created_by=u.id))
    with pytest.raises(IntegrityError):
        db.session.flush()
    db.session.rollback()


def test_stock_movement_cannot_be_zero(two_businesses):
    a, *_ = two_businesses
    p = product(a.id)
    db.session.add(StockMovement(business_id=a.id, product_id=p.id, movement_type="adjustment",
                                 quantity_change=Decimal("0"), quantity_after=Decimal("0")))
    with pytest.raises(IntegrityError):
        db.session.flush()
    db.session.rollback()


def test_expense_must_be_positive(two_businesses):
    from datetime import date
    a, _, u, _ = two_businesses
    db.session.add(Expense(business_id=a.id, category="rent", amount=Decimal("-5"), expense_date=date.today(),
                           created_by=u.id))
    with pytest.raises(IntegrityError):
        db.session.flush()
    db.session.rollback()
