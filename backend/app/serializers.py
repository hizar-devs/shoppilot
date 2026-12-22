from decimal import ROUND_HALF_UP, Decimal


def money(v) -> str:
    return str(Decimal(v).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP))


def qty(v) -> str:
    return str(Decimal(v).quantize(Decimal("0.001")))


def category_json(c) -> dict:
    return {"id": c.id, "name": c.name}


def product_json(p) -> dict:
    stock = p.inventory.quantity if p.inventory else Decimal("0")
    return {"id": p.id, "sku": p.sku, "barcode": p.barcode, "name": p.name, "description": p.description,
            "categoryId": p.category_id, "categoryName": p.category.name if p.category else None,
            "imagePath": p.image_path, "purchasePrice": money(p.purchase_price),
            "sellingPrice": money(p.selling_price), "taxRate": None if p.tax_rate is None else str(p.tax_rate),
            "reorderLevel": qty(p.reorder_level), "stock": qty(stock), "isArchived": p.is_archived,
            "isLowStock": bool(p.reorder_level > 0 and stock <= p.reorder_level)}


def movement_json(m) -> dict:
    return {"id": m.id, "productId": m.product_id, "type": m.movement_type, "change": qty(m.quantity_change),
            "after": qty(m.quantity_after), "unitCost": None if m.unit_cost is None else money(m.unit_cost),
            "referenceType": m.reference_type, "referenceId": m.reference_id, "note": m.note,
            "createdBy": m.created_by, "createdAt": m.created_at.isoformat()}


def party_json(c, extra: dict | None = None) -> dict:
    d = {"id": c.id, "name": c.name, "phone": c.phone, "email": c.email, "address": c.address, "isActive": c.is_active}
    if hasattr(c, "contact_person"):
        d["contactPerson"] = c.contact_person
    return {**d, **(extra or {})}


def sale_json(s, with_items: bool = False) -> dict:
    d = {"id": s.id, "receiptNo": s.receipt_no, "status": s.status, "customerId": s.customer_id,
         "cashierId": s.cashier_id, "subtotal": money(s.subtotal), "discountTotal": money(s.discount_total),
         "taxTotal": money(s.tax_total), "total": money(s.total), "amountPaid": money(s.amount_paid),
         "refundedTotal": money(s.refunded_total), "balanceDue": money(s.total - s.amount_paid),
         "note": s.note, "createdAt": s.created_at.isoformat()}
    if with_items:
        d["items"] = [{"id": i.id, "productId": i.product_id, "name": i.product_name, "quantity": qty(i.quantity),
                       "unitPrice": money(i.unit_price), "discount": money(i.discount), "tax": money(i.tax),
                       "lineTotal": money(i.line_total), "returnedQuantity": qty(i.returned_quantity)}
                      for i in s.items]
    return d


def purchase_json(p, with_items: bool = False) -> dict:
    d = {"id": p.id, "number": p.number, "supplierId": p.supplier_id, "status": p.status, "invoiceRef": p.invoice_ref,
         "total": money(p.total), "amountPaid": money(p.amount_paid), "balanceDue": money(p.total - p.amount_paid),
         "createdAt": p.created_at.isoformat(), "receivedAt": p.received_at.isoformat() if p.received_at else None}
    if with_items:
        d["items"] = [{"id": i.id, "productId": i.product_id, "quantity": qty(i.quantity),
                       "unitCost": money(i.unit_cost), "lineTotal": money(i.line_total)} for i in p.items]
    return d


def expense_json(e) -> dict:
    return {"id": e.id, "category": e.category, "description": e.description, "amount": money(e.amount),
            "expenseDate": e.expense_date.isoformat(), "createdBy": e.created_by}


def notification_json(n) -> dict:
    return {"id": n.id, "kind": n.kind, "title": n.title, "body": n.body, "isRead": n.is_read,
            "createdAt": n.created_at.isoformat()}
