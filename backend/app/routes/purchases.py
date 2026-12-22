from decimal import Decimal

from flask import request
from pydantic import Field

from app import security
from app.errors import ApiError
from app.extensions import db
from app.models import Business, Payment, Product, Purchase, PurchaseItem, Supplier
from app.routes import api_v1
from app.docs import accepts
from app.security import requires
from app.serializers import money, purchase_json
from app.services.audit import audit
from app.services.money import q2
from app.services.notify import notify_permission_holders
from app.services.stock import apply_movement
from app.tenancy import paginate, tenant_get, tenant_query
from app.validation import Schema, parse
from datetime import UTC, datetime


class PurchaseLine(Schema):
    product_id: int
    quantity: Decimal = Field(gt=0, max_digits=11, decimal_places=3)
    unit_cost: Decimal = Field(ge=0, max_digits=12, decimal_places=2)


class PurchaseIn(Schema):
    supplier_id: int
    invoice_ref: str | None = Field(default=None, max_length=60)
    items: list[PurchaseLine] = Field(min_length=1, max_length=200)
    status: str = Field(default="draft", pattern="^(draft|ordered)$")


class SupplierPayIn(Schema):
    method: str = Field(pattern="^(cash|card_manual|bank_transfer|other)$")
    amount: Decimal = Field(gt=0, max_digits=12, decimal_places=2)
    reference: str | None = Field(default=None, max_length=80)


@api_v1.post("/purchases")
@requires("purchase.write")
@accepts(PurchaseIn)
def create_purchase():
    d = parse(PurchaseIn)
    bid = security.current_business_id()
    supplier = tenant_get(Supplier, d.supplier_id, "Supplier")
    if not supplier.is_active:
        raise ApiError("That supplier is inactive.", 409)
    db.session.query(Business).filter_by(id=bid).with_for_update().one()
    n = db.session.query(Purchase).filter_by(business_id=bid).count() + 1
    po = Purchase(business_id=bid, number=f"PO-{n:06d}", supplier_id=supplier.id, status=d.status,
                  invoice_ref=d.invoice_ref, created_by=security.current_user().id, total=Decimal("0.00"))
    total = Decimal("0.00")
    for line in d.items:
        product = tenant_get(Product, line.product_id, "Product")
        lt = q2(line.quantity * line.unit_cost)
        po.items.append(PurchaseItem(business_id=bid, product_id=product.id, quantity=line.quantity,
                                     unit_cost=line.unit_cost, line_total=lt))
        total += lt
    po.total = total
    db.session.add(po)
    db.session.flush()
    audit("purchase.create", "purchase", po.id, {"number": po.number, "total": str(total)})
    db.session.commit()
    return {"success": True, "data": purchase_json(po, True)}, 201


@api_v1.get("/purchases")
@requires("purchase.read")
def list_purchases():
    q = tenant_query(Purchase)
    if request.args.get("supplier_id", "").isdigit():
        q = q.filter(Purchase.supplier_id == int(request.args["supplier_id"]))
    if request.args.get("status"):
        q = q.filter(Purchase.status == request.args["status"])
    return paginate(q.order_by(Purchase.id.desc()), purchase_json)


@api_v1.get("/purchases/<int:purchase_id>")
@requires("purchase.read")
def get_purchase(purchase_id):
    return {"success": True, "data": purchase_json(tenant_get(Purchase, purchase_id, "Purchase"), True)}


@api_v1.post("/purchases/<int:purchase_id>/receive")
@requires("purchase.receive")
def receive_purchase(purchase_id):
    po = tenant_get(Purchase, purchase_id, "Purchase")
    if po.status not in ("draft", "ordered"):
        raise ApiError(f"A {po.status} purchase cannot be received.", 409)
    user = security.current_user()
    for item in sorted(po.items, key=lambda i: i.product_id):
        apply_movement(item.product_id, item.quantity, "purchase", reference_type="purchase", reference_id=po.id,
                       unit_cost=item.unit_cost, user_id=user.id, note=po.number)
        product = db.session.get(Product, item.product_id)
        product.purchase_price = item.unit_cost  # the latest cost becomes the product's cost price
    po.status, po.received_at = "received", datetime.now(UTC)
    audit("purchase.receive", "purchase", po.id)
    notify_permission_holders(po.business_id, "report.read", "purchase", f"Stock received: {po.number}",
                              f"Total {money(po.total)}", exclude_user_id=user.id)
    db.session.commit()
    return {"success": True, "data": purchase_json(po, True)}


@api_v1.post("/purchases/<int:purchase_id>/cancel")
@requires("purchase.write")
def cancel_purchase(purchase_id):
    po = tenant_get(Purchase, purchase_id, "Purchase")
    if po.status not in ("draft", "ordered"):
        raise ApiError("Only draft or ordered purchases can be cancelled.", 409)
    po.status = "cancelled"
    audit("purchase.cancel", "purchase", po.id)
    db.session.commit()
    return {"success": True, "data": purchase_json(po)}


@api_v1.post("/purchases/<int:purchase_id>/payments")
@requires("purchase.write")
@accepts(SupplierPayIn)
def pay_supplier(purchase_id):
    d = parse(SupplierPayIn)
    po = tenant_get(Purchase, purchase_id, "Purchase")
    if po.status == "cancelled":
        raise ApiError("This purchase was cancelled.", 409)
    if d.amount > po.total - po.amount_paid:
        raise ApiError("That is more than is owed on this purchase.", 422, {"amount": f"Owed: {money(po.total - po.amount_paid)}"})
    db.session.add(Payment(business_id=po.business_id, direction="out", method=d.method, amount=d.amount,
                           purchase_id=po.id, reference=d.reference, created_by=security.current_user().id))
    po.amount_paid += d.amount
    audit("purchase.payment", "purchase", po.id, {"amount": str(d.amount)})
    db.session.commit()
    return {"success": True, "data": purchase_json(po)}


@api_v1.get("/suppliers/<int:supplier_id>/summary")
@requires("supplier.read")
def supplier_summary(supplier_id):
    s = tenant_get(Supplier, supplier_id, "Supplier")
    rows = tenant_query(Purchase).filter(Purchase.supplier_id == s.id, Purchase.status != "cancelled").all()
    owed = sum((p.total - p.amount_paid for p in rows), Decimal("0"))
    return {"success": True, "data": {"outstandingBalance": money(owed), "purchaseCount": len(rows),
                                      "recentPurchases": [purchase_json(p) for p in sorted(rows, key=lambda p: -p.id)[:20]]}}
