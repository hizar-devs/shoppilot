from datetime import date
from decimal import Decimal

from app.extensions import db
from app.models import Notification, Payment, User
from tests.conftest import PRODUCT, Api, GOOD_PW, add_member, register
from tests.test_sales import sell


def make_po(api, supplier_id, pid, qty="10", cost="45.00", **kw):
    return api.post("/purchases", {"supplier_id": supplier_id, "items": [{"product_id": pid, "quantity": qty, "unit_cost": cost}], **kw})


def test_purchase_receive_updates_stock_cost_and_ledger(shop):
    api, _, pa, _ = shop
    sup = api.post("/suppliers", {"name": "Metro Wholesale"}).get_json()["data"]["id"]
    po = make_po(api, sup, pa["id"]).get_json()["data"]
    assert po["number"] == "PO-000001" and po["total"] == "450.00" and po["status"] == "draft"
    assert api.get(f"/products/{pa['id']}").get_json()["data"]["stock"] == "20.000"  # nothing until received
    assert api.post(f"/purchases/{po['id']}/receive").status_code == 200
    p = api.get(f"/products/{pa['id']}").get_json()["data"]
    assert p["stock"] == "30.000" and p["purchasePrice"] == "45.00"
    assert api.post(f"/purchases/{po['id']}/receive").status_code == 409  # cannot receive twice
    assert api.post(f"/purchases/{po['id']}/cancel").status_code == 409


def test_supplier_payments_cannot_exceed_balance(shop):
    api, _, pa, _ = shop
    sup = api.post("/suppliers", {"name": "Sup Co"}).get_json()["data"]["id"]
    po = make_po(api, sup, pa["id"]).get_json()["data"]
    pay = lambda amt: api.post(f"/purchases/{po['id']}/payments", {"method": "bank_transfer", "amount": amt})
    assert pay("100").status_code == 200
    assert pay("400").status_code == 422
    assert pay("350").get_json()["data"]["balanceDue"] == "0.00"
    s = api.get(f"/suppliers/{sup}/summary").get_json()["data"]
    assert s["outstandingBalance"] == "0.00" and s["purchaseCount"] == 1
    assert Payment.query.filter_by(direction="out").count() == 2


def test_cashier_cannot_touch_purchases_or_suppliers(app, shop):
    api, _, pa, _ = shop
    c = add_member(app, "a@example.com", "cashier", "c@example.com")
    assert c.get("/purchases").status_code == 403
    assert c.post("/suppliers", {"name": "X Y"}).status_code == 403
    assert c.get("/reports/summary").status_code == 403
    assert c.get("/dashboard").status_code == 403
    assert c.post("/expenses", {"category": "rent", "amount": "5", "expense_date": "2026-01-01"}).status_code == 403


def test_cannot_use_another_business_supplier_or_product_in_purchase(shop):
    a, b, pa, pb = shop
    sup_b = b.post("/suppliers", {"name": "Their Supplier"}).get_json()["data"]["id"]
    sup_a = a.post("/suppliers", {"name": "Mine"}).get_json()["data"]["id"]
    assert make_po(a, sup_b, pa["id"]).status_code == 404
    assert make_po(a, sup_a, pb["id"]).status_code == 404
    po_a = make_po(a, sup_a, pa["id"]).get_json()["data"]["id"]
    assert b.get(f"/purchases/{po_a}").status_code == 404
    assert b.post(f"/purchases/{po_a}/receive").status_code == 404
    assert b.post(f"/purchases/{po_a}/payments", {"method": "cash", "amount": "1"}).status_code == 404
    assert b.get(f"/suppliers/{sup_a}/summary").status_code == 404


def test_financial_report_is_exact(shop):
    """Hand-computed: 3 x 100.00 at cost 60.00, 10% tax, 1 returned, expense 50.00."""
    api, *_ = shop
    api.put("/business", {"name": "Shop A", "currency": "PKR", "default_tax_rate": "10", "allow_negative_stock": False})
    p = api.post("/products", {**PRODUCT, "sku": "F", "purchase_price": "60.00", "selling_price": "100.00",
                               "opening_stock": "10"}).get_json()["data"]
    sale = sell(api, p["id"], qty="3", amount="330").get_json()["data"]  # 300 + 30 tax
    item = sale["items"][0]["id"]
    api.post(f"/sales/{sale['id']}/refund", {"items": [{"sale_item_id": item, "quantity": "1"}], "method": "cash", "reason": "faulty"})
    api.post("/expenses", {"category": "rent", "amount": "50.00", "expense_date": date.today().isoformat()})
    r = api.get("/reports/summary").get_json()["data"]
    assert r["revenue"] == "200.00"            # 2 kept x 100.00, tax excluded
    assert r["costOfGoodsSold"] == "120.00"    # 2 x 60.00
    assert r["grossProfit"] == "80.00"
    assert r["expenses"] == "50.00" and r["netProfit"] == "30.00"
    assert r["taxCollected"] == "20.00"
    assert r["expensesByCategory"] == {"rent": "50.00"}


def test_dashboard_numbers_come_from_database(shop):
    api, _, pa, _ = shop
    sell(api, pa["id"], qty="2", amount="120")
    sup = api.post("/suppliers", {"name": "Sup"}).get_json()["data"]["id"]
    api.post("/customers", {"name": "Cust"})
    d = api.get("/dashboard").get_json()["data"]
    assert d["totalProducts"] == 1 and d["totalCustomers"] == 1 and d["totalSuppliers"] == 1
    assert d["stockValue"] == "720.00"  # 18 x 40.00
    assert d["todaySales"] == {"count": 1, "revenue": "120.00"}
    assert len(d["recentSales"]) == 1 and len(d["salesChart"]) == 1


def test_empty_business_dashboard_is_all_zero(app, api):
    register(api, "z@example.com", "Empty")
    d = api.get("/dashboard").get_json()["data"]
    assert d["totalProducts"] == 0 and d["monthRevenue"] == "0.00" and d["salesChart"] == []


def test_expenses_validation_and_filters(shop):
    api, *_ = shop
    ok = {"category": "utilities", "amount": "12.50", "expense_date": "2026-03-05"}
    assert api.post("/expenses", ok).status_code == 201
    assert api.post("/expenses", {**ok, "amount": "0"}).status_code == 422
    assert api.post("/expenses", {**ok, "expense_date": "not-a-date"}).status_code == 422
    assert api.get("/expenses?from=2026-03-01&to=2026-03-31").get_json()["meta"]["total"] == 1
    assert api.get("/expenses?from=2026-04-01").get_json()["meta"]["total"] == 0
    assert api.get("/expenses?from=garbage").status_code == 400


def test_customer_search_and_deactivation(shop):
    api, *_ = shop
    cid = api.post("/customers", {"name": "Fatima Khan", "phone": "0300-1", "email": "f@example.com"}).get_json()["data"]["id"]
    assert api.get("/customers?q=fatima").get_json()["meta"]["total"] == 1
    assert api.post("/customers", {"name": "Bad", "email": "not-an-email"}).status_code == 422
    api.put(f"/customers/{cid}", {"name": "Fatima Khan", "is_active": False})
    assert api.get("/customers?active=true").get_json()["meta"]["total"] == 0


# ---- employees & permissions --------------------------------------------------------------
def test_only_owner_manages_employees(app, shop):
    api, *_ = shop
    new = {"email": "w@example.com", "full_name": "Worker", "password": GOOD_PW, "role": "cashier"}
    assert api.post("/employees", new).status_code == 201
    assert api.post("/employees", new).status_code == 409
    mgr = add_member(app, "a@example.com", "manager", "m@example.com")
    assert mgr.get("/employees").status_code == 200
    assert mgr.post("/employees", {**new, "email": "x@example.com"}).status_code == 403
    cashier = Api(app)
    assert cashier.post("/auth/login", {"email": "w@example.com", "password": GOOD_PW}).status_code == 200
    assert cashier.get("/employees").status_code == 403


def test_employee_safeguards(shop):
    api, *_ = shop
    emp = api.get("/employees").get_json()["data"]
    me = emp[0]
    assert api.put(f"/employees/{me['id']}", {"role": "cashier", "is_active": True}).status_code == 409  # not yourself
    assert api.put(f"/employees/{me['id']}", {"role": "owner", "is_active": False}).status_code == 409
    new = api.post("/employees", {"email": "w@example.com", "full_name": "Worker", "password": GOOD_PW, "role": "cashier"}).get_json()["data"]
    assert api.put(f"/employees/{new['id']}", {"role": "manager", "is_active": True}).get_json()["data"]["role"] == "manager"


def test_deactivated_employee_loses_access_immediately(app, shop):
    api, *_ = shop
    new = api.post("/employees", {"email": "w@example.com", "full_name": "Worker", "password": GOOD_PW, "role": "cashier"}).get_json()["data"]
    w = Api(app)
    w.post("/auth/login", {"email": "w@example.com", "password": GOOD_PW})
    assert w.get("/products").status_code == 200
    api.put(f"/employees/{new['id']}", {"role": "cashier", "is_active": False})
    assert w.get("/products").status_code == 403  # membership revoked on the next request


def test_cannot_manage_other_business_employees(shop):
    a, b, *_ = shop
    other = b.get("/employees").get_json()["data"][0]["id"]
    assert a.put(f"/employees/{other}", {"role": "cashier", "is_active": False}).status_code == 404
    assert a.get(f"/employees/{other}/activity").status_code == 404


def test_employee_activity_and_audit_log(shop):
    api, *_ = shop
    me = api.get("/employees").get_json()["data"][0]["id"]
    acts = api.get(f"/employees/{me}/activity").get_json()["data"]
    assert any(a["action"] == "product.create" for a in acts)
    assert api.get("/audit-logs").get_json()["meta"]["total"] > 0


# ---- notifications ----------------------------------------------------------------------------
def test_announcement_reaches_team_and_read_state_is_per_user(app, shop):
    api, *_ = shop
    c = add_member(app, "a@example.com", "cashier", "c@example.com")
    assert c.post("/announcements", {"title": "Closed Friday"}).status_code == 403
    assert api.post("/announcements", {"title": "Closed Friday", "body": "Eid holiday"}).status_code == 201
    mine = c.get("/notifications?unread=true").get_json()
    assert mine["meta"]["total"] == 1
    nid = mine["data"][0]["id"]
    assert c.post(f"/notifications/{nid}/read").get_json()["data"]["isRead"] is True
    assert c.get("/notifications?unread=true").get_json()["meta"]["total"] == 0
    assert api.get("/notifications?unread=true").get_json()["meta"]["total"] >= 1  # owner's copy untouched


def test_cannot_read_someone_elses_notification(app, shop):
    api, b, *_ = shop
    api.post("/announcements", {"title": "Hello team"})
    n = api.get("/notifications").get_json()["data"][0]["id"]
    assert b.post(f"/notifications/{n}/read").status_code == 404
    c = add_member(app, "a@example.com", "cashier", "c@example.com")
    assert c.post(f"/notifications/{n}/read").status_code == 404  # same business, different user


# ---- platform admin ------------------------------------------------------------------------------
def test_platform_admin_can_deactivate_a_business(app, shop):
    api, b, *_ = shop
    assert api.get("/admin/businesses").status_code == 403
    root = Api(app)
    register(root, "root@example.com", "Platform")
    User.query.filter_by(email="root@example.com").one().is_platform_admin = True
    db.session.commit()
    ids = {x["name"]: x["id"] for x in root.get("/admin/businesses").get_json()["data"]}
    assert root.post(f"/admin/businesses/{ids['Shop B']}/deactivate").status_code == 200
    assert b.get("/products").status_code == 403  # suspended business is locked out
    root.post(f"/admin/businesses/{ids['Shop B']}/activate")
    assert b.get("/products").status_code == 200
