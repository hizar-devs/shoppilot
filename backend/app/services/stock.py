"""The single place where stock quantities change.

Every change locks the inventory row, writes an immutable StockMovement and updates the quantity
in the caller's transaction, so stock can never drift from its ledger.
"""

from decimal import Decimal

from app.errors import ApiError
from app.extensions import db
from app.models import Business, Inventory, Notification, Product, StockMovement, BusinessMembership
from app.security import current_business_id


def _notify_low_stock(product: Product, quantity: Decimal) -> None:
    members = BusinessMembership.query.filter_by(business_id=product.business_id, is_active=True).all()
    for m in members:
        if any(p.key == "inventory.adjust" for p in m.role.permissions):
            db.session.add(Notification(business_id=product.business_id, user_id=m.user_id, kind="low_stock",
                                        title=f"Low stock: {product.name}",
                                        body=f"{product.name} ({product.sku}) is down to {quantity}."))


def apply_movement(product_id: int, change: Decimal, movement_type: str, *, reference_type: str | None = None,
                   reference_id: int | None = None, note: str | None = None, unit_cost: Decimal | None = None,
                   user_id: int | None = None) -> StockMovement:
    business_id = current_business_id()
    change = Decimal(change)
    if change == 0:
        raise ApiError("Quantity change cannot be zero.", 422)
    inv = (Inventory.query.filter_by(business_id=business_id, product_id=product_id)
           .with_for_update().first())  # row lock: concurrent sales serialise here (no-op on SQLite)
    if inv is None:
        raise ApiError("Product not found.", 404)
    business = db.session.get(Business, business_id)
    new_qty = inv.quantity + change
    if new_qty < 0 and not business.allow_negative_stock:
        raise ApiError("Not enough stock.", 409, {"quantity": f"Only {inv.quantity} in stock."})
    was_low = _is_low(inv.product, inv.quantity)
    inv.quantity = new_qty
    movement = StockMovement(business_id=business_id, product_id=product_id, movement_type=movement_type,
                             quantity_change=change, quantity_after=new_qty, unit_cost=unit_cost,
                             reference_type=reference_type, reference_id=reference_id, note=note,
                             created_by=user_id)
    db.session.add(movement)
    if change < 0 and not was_low and _is_low(inv.product, new_qty):
        _notify_low_stock(inv.product, new_qty)  # only when crossing the threshold, not on every sale
    return movement


def _is_low(product: Product, quantity: Decimal) -> bool:
    return product.reorder_level > 0 and quantity <= product.reorder_level
