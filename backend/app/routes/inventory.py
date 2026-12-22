from decimal import Decimal

from flask import request
from pydantic import Field, model_validator

from app import security
from app.errors import ApiError
from app.extensions import db
from app.models import Inventory, Product, StockMovement
from app.routes import api_v1
from app.docs import accepts
from app.security import requires
from app.serializers import money, movement_json, product_json, qty
from app.services.audit import audit
from app.services.stock import apply_movement
from app.tenancy import paginate, tenant_get, tenant_query
from app.validation import Schema, parse


class AdjustIn(Schema):
    """Either a relative `change` or an absolute counted `set_to`, plus a required reason."""

    change: Decimal | None = Field(default=None, max_digits=11, decimal_places=3)
    set_to: Decimal | None = Field(default=None, ge=0, max_digits=11, decimal_places=3)
    note: str = Field(min_length=3, max_length=255)

    @model_validator(mode="after")
    def _one_of(self):
        if (self.change is None) == (self.set_to is None):
            raise ValueError("Provide exactly one of change or set_to.")
        return self


@api_v1.get("/inventory")
@requires("inventory.read")
def list_inventory():
    q = tenant_query(Product).filter(Product.is_archived.is_(False))
    if request.args.get("low_stock", "").lower() == "true":
        q = q.join(Inventory, Inventory.product_id == Product.id).filter(
            Product.reorder_level > 0, Inventory.quantity <= Product.reorder_level)
    return paginate(q.order_by(Product.name, Product.id), product_json)


@api_v1.get("/inventory/valuation")
@requires("inventory.read")
def valuation():
    rows = (db.session.query(Product.purchase_price, Inventory.quantity)
            .join(Inventory, Inventory.product_id == Product.id)
            .filter(Product.business_id == security.current_business_id(), Product.is_archived.is_(False)).all())
    total = sum((Decimal(price) * Decimal(q) for price, q in rows if q > 0), Decimal("0"))
    units = sum((Decimal(q) for _, q in rows if q > 0), Decimal("0"))
    return {"success": True, "data": {"stockValue": money(total), "units": qty(units), "products": len(rows),
                                      "basis": "purchase price x quantity on hand"}}


@api_v1.post("/inventory/<int:product_id>/adjust")
@requires("inventory.adjust")
@accepts(AdjustIn)
def adjust(product_id):
    data = parse(AdjustIn)
    p = tenant_get(Product, product_id, "Product")
    current = p.inventory.quantity
    change = data.change if data.change is not None else data.set_to - current
    if change == 0:
        raise ApiError("That would not change the stock level.", 422)
    apply_movement(p.id, change, "adjustment", note=data.note, user_id=security.current_user().id)
    audit("inventory.adjust", "product", p.id, {"change": str(change), "note": data.note})
    db.session.commit()
    db.session.refresh(p)
    return {"success": True, "data": product_json(p)}


@api_v1.get("/inventory/movements")
@requires("inventory.adjust")
def movements():
    q = tenant_query(StockMovement)
    if request.args.get("product_id", "").isdigit():
        q = q.filter(StockMovement.product_id == int(request.args["product_id"]))
    return paginate(q.order_by(StockMovement.id.desc()), movement_json)
