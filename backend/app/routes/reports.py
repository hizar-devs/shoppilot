from datetime import UTC, date, datetime, timedelta
from decimal import Decimal

from app import security
from app.extensions import db
from app.models import Customer, Inventory, Notification, Payment, Product, Purchase, Sale, Supplier
from app.routes import api_v1
from app.routes.expenses import parse_date
from app.security import requires
from app.serializers import money, sale_json
from app.services import reports
from app.tenancy import tenant_query


def _money_tree(d: dict) -> dict:
    out = {}
    for k, v in d.items():
        if isinstance(v, Decimal): out[k] = money(v)
        elif isinstance(v, dict): out[k] = {kk: money(vv) for kk, vv in v.items()}
        elif isinstance(v, list): out[k] = [{kk: (money(vv) if isinstance(vv, Decimal) else vv) for kk, vv in row.items()} for row in v]
        else: out[k] = v
    return out


@api_v1.get("/reports/summary")
@requires("report.read")
def report_summary():
    start, end = parse_date("from"), parse_date("to")
    data = reports.summary(security.current_business_id(), start, end, by_day=True)
    data["outstandingFromCustomers"] = reports.outstanding_receivables(security.current_business_id())
    return {"success": True, "data": _money_tree(data), "definitions": reports.__doc__.strip()}


@api_v1.get("/reports/payments")
@requires("report.read")
def payment_history():
    from app.serializers import money as m
    from app.tenancy import paginate
    return paginate(tenant_query(Payment).order_by(Payment.id.desc()), lambda p: {
        "id": p.id, "direction": p.direction, "method": p.method, "amount": m(p.amount), "saleId": p.sale_id,
        "purchaseId": p.purchase_id, "reference": p.reference, "createdAt": p.created_at.isoformat()})


@api_v1.get("/dashboard")
@requires("report.read")
def dashboard():
    bid = security.current_business_id()
    today = datetime.now(UTC).date()
    month_start = today.replace(day=1)
    products = tenant_query(Product).filter(Product.is_archived.is_(False))
    rows = (db.session.query(Product.purchase_price, Inventory.quantity, Product.reorder_level)
            .join(Inventory, Inventory.product_id == Product.id)
            .filter(Product.business_id == bid, Product.is_archived.is_(False)).all())
    stock_value = sum((Decimal(p) * Decimal(q) for p, q, _ in rows if q > 0), Decimal("0"))
    low = sum(1 for _, q, r in rows if r > 0 and q <= r)
    t, mth = reports.summary(bid, today, today), reports.summary(bid, month_start, today)
    series = reports.summary(bid, today - timedelta(days=13), today, by_day=True)["days"]
    recent = tenant_query(Sale).order_by(Sale.id.desc()).limit(8).all()
    unread = tenant_query(Notification).filter(Notification.user_id == security.current_user().id,
                                               Notification.is_read.is_(False)).count()
    return {"success": True, "data": {
        "totalProducts": products.count(), "stockValue": money(stock_value), "lowStockCount": low,
        "todaySales": {"count": t["salesCount"], "revenue": money(t["revenue"])},
        "monthRevenue": money(mth["revenue"]), "monthGrossProfit": money(mth["grossProfit"]),
        "monthExpenses": money(mth["expenses"]), "monthNetProfit": money(mth["netProfit"]),
        "expensesByCategory": {k: money(v) for k, v in mth["expensesByCategory"].items()},
        "totalCustomers": tenant_query(Customer).filter(Customer.is_active.is_(True)).count(),
        "totalSuppliers": tenant_query(Supplier).filter(Supplier.is_active.is_(True)).count(),
        "recentSales": [sale_json(s) for s in recent], "unreadNotifications": unread,
        "salesChart": [{"date": d["date"], "revenue": money(d["revenue"])} for d in series]}}
