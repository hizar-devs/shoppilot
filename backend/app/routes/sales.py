from collections import defaultdict
from decimal import Decimal

from flask import request
from pydantic import Field

from app import security
from app.errors import ApiError
from app.extensions import db
from app.models import Business, Customer, Payment, Product, Sale, SaleItem
from app.routes import api_v1
from app.docs import accepts
from app.security import has_permission, requires
from app.serializers import money, sale_json
from app.services.audit import audit
from app.services.money import q2
from app.services.notify import notify_permission_holders
from app.services.stock import apply_movement
from app.tenancy import paginate, tenant_get, tenant_query
from app.validation import Schema, parse

QTY = dict(gt=0, max_digits=11, decimal_places=3)


class LineIn(Schema):
    product_id: int
    quantity: Decimal = Field(**QTY)
    discount: Decimal = Field(default=Decimal("0"), ge=0, max_digits=12, decimal_places=2)  # amount off this line


class PayIn(Schema):
    method: str = Field(pattern="^(cash|card_manual|bank_transfer|other)$")
    amount: Decimal = Field(gt=0, max_digits=12, decimal_places=2)
    reference: str | None = Field(default=None, max_length=80)


class SaleIn(Schema):
    customer_id: int | None = None
    items: list[LineIn] = Field(min_length=1, max_length=200)
    payments: list[PayIn] = Field(default_factory=list, max_length=10)
    note: str | None = Field(default=None, max_length=255)


class RefundLine(Schema):
    sale_item_id: int
    quantity: Decimal = Field(**QTY)


class RefundIn(Schema):
    items: list[RefundLine] = Field(min_length=1)
    method: str = Field(pattern="^(cash|card_manual|bank_transfer|other)$")
    reason: str = Field(min_length=3, max_length=255)


def _next_receipt_no(business_id: int) -> str:
    # Locking the business row serialises receipt numbering between concurrent sales.
    db.session.query(Business).filter_by(id=business_id).with_for_update().one()
    count = db.session.query(Sale).filter_by(business_id=business_id).count()
    return f"R-{count + 1:06d}"


@api_v1.post("/sales")
@requires("sale.create")
@accepts(SaleIn)
def create_sale():
    data = parse(SaleIn)
    user, business_id = security.current_user(), security.current_business_id()
    business = db.session.get(Business, business_id)
    customer = tenant_get(Customer, data.customer_id, "Customer") if data.customer_id else None
    if customer is not None and not customer.is_active:
        raise ApiError("That customer account is inactive.", 409)

    wanted: dict[int, list[LineIn]] = defaultdict(list)
    for line in data.items:
        wanted[line.product_id].append(line)
    sale = Sale(business_id=business_id, receipt_no=_next_receipt_no(business_id), customer_id=customer and customer.id,
                cashier_id=user.id, note=data.note, subtotal=0, total=0)
    subtotal = discount_total = tax_total = Decimal("0.00")
    prepared = []
    for product_id in sorted(wanted):  # fixed order avoids deadlocks between concurrent sales
        product = tenant_query(Product).filter(Product.id == product_id).first()
        if product is None or product.is_archived:
            raise ApiError(f"Product {product_id} is not available.", 404)
        quantity = sum((l.quantity for l in wanted[product_id]), Decimal("0"))
        discount = q2(sum((l.discount for l in wanted[product_id]), Decimal("0")))
        gross = q2(product.selling_price * quantity)
        if discount > 0 and not has_permission("sale.discount"):
            raise ApiError("You do not have permission to give discounts.", 403)
        if discount > gross:
            raise ApiError(f"Discount on {product.name} is more than the line total.", 422)
        rate = product.tax_rate if product.tax_rate is not None else business.default_tax_rate
        tax = q2((gross - discount) * rate / Decimal(100))
        prepared.append((product, quantity, gross, discount, tax))
        subtotal += gross; discount_total += discount; tax_total += tax
    sale.subtotal, sale.discount_total, sale.tax_total = subtotal, discount_total, tax_total
    sale.total = subtotal - discount_total + tax_total

    paid = sum((p.amount for p in data.payments), Decimal("0"))
    if customer is None and paid < sale.total:
        raise ApiError("Full payment is required unless the sale is on a customer's account.", 422,
                       {"payments": f"Total due is {money(sale.total)}."})
    overpay = paid - sale.total
    cash = sum((p.amount for p in data.payments if p.method == "cash"), Decimal("0"))
    if overpay > cash:
        raise ApiError("Only cash payments can exceed the total (to give change).", 422)
    db.session.add(sale)
    db.session.flush()
    for product, quantity, gross, discount, tax in prepared:
        unit_price = product.selling_price
        db.session.add(SaleItem(business_id=business_id, sale_id=sale.id, product_id=product.id,
                                product_name=product.name, quantity=quantity, unit_price=unit_price,
                                unit_cost=product.purchase_price, discount=discount, tax=tax,
                                line_total=gross - discount + tax))
        apply_movement(product.id, -quantity, "sale", reference_type="sale", reference_id=sale.id,
                       user_id=user.id, note=sale.receipt_no)
    change_left = max(overpay, Decimal("0"))
    recorded = Decimal("0")
    for p in data.payments:  # change is taken out of cash payments, so recorded money equals what stayed
        amount = p.amount
        if p.method == "cash" and change_left > 0:
            cut = min(change_left, amount)
            amount, change_left = amount - cut, change_left - cut
        if amount > 0:
            db.session.add(Payment(business_id=business_id, direction="in", method=p.method, amount=amount,
                                   sale_id=sale.id, reference=p.reference, created_by=user.id))
            recorded += amount
    sale.amount_paid = recorded
    audit("sale.create", "sale", sale.id, {"receipt": sale.receipt_no, "total": str(sale.total)})
    notify_permission_holders(business_id, "report.read", "sale", f"Sale {sale.receipt_no}",
                              f"Total {money(sale.total)} {business.currency}", exclude_user_id=user.id)
    db.session.commit()
    body = sale_json(sale, with_items=True)
    body["changeDue"] = money(max(overpay, Decimal("0")))
    return {"success": True, "data": body}, 201


@api_v1.get("/sales")
@requires("sale.read")
def list_sales():
    q = tenant_query(Sale)
    if request.args.get("customer_id", "").isdigit():
        q = q.filter(Sale.customer_id == int(request.args["customer_id"]))
    if request.args.get("status"):
        q = q.filter(Sale.status == request.args["status"])
    term = request.args.get("q", "").strip()
    if term:
        q = q.filter(Sale.receipt_no.ilike(f"%{term}%"))
    return paginate(q.order_by(Sale.id.desc()), sale_json)


@api_v1.get("/sales/<int:sale_id>")
@requires("sale.read")
def get_sale(sale_id):
    return {"success": True, "data": sale_json(tenant_get(Sale, sale_id, "Sale"), with_items=True)}


@api_v1.get("/sales/<int:sale_id>/receipt")
@requires("sale.read")
def receipt(sale_id):
    sale = tenant_get(Sale, sale_id, "Sale")
    business = db.session.get(Business, sale.business_id)
    customer = db.session.get(Customer, sale.customer_id) if sale.customer_id else None
    pays = Payment.query.filter_by(business_id=sale.business_id, sale_id=sale.id).order_by(Payment.id).all()
    return {"success": True, "data": {
        **sale_json(sale, with_items=True), "businessName": business.name, "currency": business.currency,
        "customerName": customer.name if customer else None,
        "payments": [{"method": p.method, "direction": p.direction, "amount": money(p.amount)} for p in pays],
        "notice": "Card and bank payments are recorded by staff; ShopPilot does not process payments."}}


@api_v1.post("/sales/<int:sale_id>/refund")
@requires("sale.refund")
@accepts(RefundIn)
def refund(sale_id):
    data = parse(RefundIn)
    user = security.current_user()
    sale = tenant_get(Sale, sale_id, "Sale")
    if sale.status in ("refunded", "void"):
        raise ApiError("This sale cannot be refunded.", 409)
    items = {i.id: i for i in sale.items}
    total_refund = Decimal("0.00")
    for line in data.items:
        item = items.get(line.sale_item_id)
        if item is None:
            raise ApiError("That item is not on this sale.", 404)
        if line.quantity > item.quantity - item.returned_quantity:
            raise ApiError(f"Cannot return more than was sold of {item.product_name}.", 422)
        before, after = item.returned_quantity, item.returned_quantity + line.quantity
        # Telescoping rounding: the sum of partial refunds can never exceed the line total.
        amount = q2(item.line_total * after / item.quantity) - q2(item.line_total * before / item.quantity)
        item.returned_quantity = after
        total_refund += amount
        apply_movement(item.product_id, line.quantity, "return", reference_type="sale", reference_id=sale.id,
                       user_id=user.id, note=f"Refund: {data.reason}")
    sale.refunded_total += total_refund
    fully = all(i.returned_quantity == i.quantity for i in items.values())
    sale.status = "refunded" if fully else "partially_refunded"
    if total_refund > 0:
        db.session.add(Payment(business_id=sale.business_id, direction="out", method=data.method, amount=total_refund,
                               sale_id=sale.id, reference=data.reason[:80], created_by=user.id))
    audit("sale.refund", "sale", sale.id, {"amount": str(total_refund), "reason": data.reason})
    notify_permission_holders(sale.business_id, "report.read", "sale", f"Refund on {sale.receipt_no}",
                              f"{money(total_refund)} refunded. Reason: {data.reason}", exclude_user_id=user.id)
    db.session.commit()
    return {"success": True, "data": sale_json(sale, with_items=True)}
