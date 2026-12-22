from decimal import Decimal

from app.models import Payment, Sale, StockMovement
from tests.conftest import PRODUCT, Api, add_member


def sell(api, pid, qty="2", pay="cash", amount="120.00", **extra):
    body = {"items": [{"product_id": pid, "quantity": qty}], "payments": [{"method": pay, "amount": amount}], **extra}
    return api.post("/sales", body)


def test_sale_deducts_stock_and_computes_totals(shop):
    api, _, pa, _ = shop
    r = sell(api, pa["id"])
    assert r.status_code == 201
    d = r.get_json()["data"]
    assert d["receiptNo"] == "R-000001" and d["total"] == "120.00" and d["balanceDue"] == "0.00"
    assert api.get(f"/products/{pa['id']}").get_json()["data"]["stock"] == "18.000"
    assert StockMovement.query.filter_by(movement_type="sale").one().quantity_change == Decimal("-2")


def test_client_cannot_set_prices(shop):
    api, _, pa, _ = shop
    r = api.post("/sales", {"items": [{"product_id": pa["id"], "quantity": "1", "unit_price": "1"}],
                            "payments": [{"method": "cash", "amount": "60"}]})
    assert r.status_code == 422  # unknown field rejected; price always comes from the database


def test_tax_and_rounding_are_exact(shop):
    api, *_ = shop
    api.put("/business", {"name": "Shop A", "currency": "PKR", "default_tax_rate": "17.5", "allow_negative_stock": False})
    p = api.post("/products", {**PRODUCT, "sku": "T", "selling_price": "9.99", "opening_stock": "10"}).get_json()["data"]
    d = sell(api, p["id"], qty="3", amount="40").get_json()["data"]
    # 3 x 9.99 = 29.97; 17.5% = 5.24475 -> 5.24 ; total 35.21
    assert d["subtotal"] == "29.97" and d["taxTotal"] == "5.24" and d["total"] == "35.21" and d["changeDue"] == "4.79"
    assert Payment.query.filter_by(sale_id=d["id"]).one().amount == Decimal("35.21")  # change is not income


def test_insufficient_stock_rolls_everything_back(shop):
    api, _, pa, _ = shop
    r = sell(api, pa["id"], qty="21", amount="1260")
    assert r.status_code == 409
    assert api.get(f"/products/{pa['id']}").get_json()["data"]["stock"] == "20.000"
    assert api.get("/sales").get_json()["meta"]["total"] == 0


def test_underpayment_needs_a_customer_account(shop):
    api, _, pa, _ = shop
    assert sell(api, pa["id"], amount="50").status_code == 422
    cust = api.post("/customers", {"name": "Ali"}).get_json()["data"]["id"]
    d = sell(api, pa["id"], amount="50", customer_id=cust).get_json()["data"]
    assert d["balanceDue"] == "70.00"
    assert api.get(f"/customers/{cust}").get_json()["data"]["outstandingBalance"] == "70.00"


def test_card_cannot_overpay(shop):
    api, _, pa, _ = shop
    assert sell(api, pa["id"], pay="card_manual", amount="200").status_code == 422


def test_duplicate_lines_are_merged_and_receipt_numbers_increment(shop):
    api, _, pa, _ = shop
    body = {"items": [{"product_id": pa["id"], "quantity": "1"}, {"product_id": pa["id"], "quantity": "1"}],
            "payments": [{"method": "cash", "amount": "120"}]}
    assert api.post("/sales", body).get_json()["data"]["items"][0]["quantity"] == "2.000"
    assert sell(api, pa["id"]).get_json()["data"]["receiptNo"] == "R-000002"


def test_discount_needs_permission_and_cannot_exceed_line(app, shop):
    api, _, pa, _ = shop
    cashier = add_member(app, "a@example.com", "cashier", "c@example.com")
    body = {"items": [{"product_id": pa["id"], "quantity": "1", "discount": "10"}],
            "payments": [{"method": "cash", "amount": "60"}]}
    assert cashier.post("/sales", body).status_code == 403
    assert api.post("/sales", body).status_code == 201  # owner holds sale.discount
    body["items"][0]["discount"] = "61"
    assert api.post("/sales", body).status_code == 422


def test_cashier_can_sell_but_not_refund(app, shop):
    api, _, pa, _ = shop
    cashier = add_member(app, "a@example.com", "cashier", "c@example.com")
    sid = sell(cashier, pa["id"]).get_json()["data"]["id"]
    item = api.get(f"/sales/{sid}").get_json()["data"]["items"][0]["id"]
    r = cashier.post(f"/sales/{sid}/refund", {"items": [{"sale_item_id": item, "quantity": "1"}], "method": "cash", "reason": "changed mind"})
    assert r.status_code == 403


def test_partial_then_full_refund_restocks_and_never_exceeds_total(shop):
    api, _, pa, _ = shop
    api.put("/business", {"name": "Shop A", "currency": "PKR", "default_tax_rate": "7", "allow_negative_stock": False})
    p = api.post("/products", {**PRODUCT, "sku": "R", "selling_price": "3.33", "opening_stock": "10"}).get_json()["data"]
    sale = sell(api, p["id"], qty="3", amount="20").get_json()["data"]
    item = sale["items"][0]["id"]
    refund = lambda q: api.post(f"/sales/{sale['id']}/refund", {"items": [{"sale_item_id": item, "quantity": q}],
                                                                   "method": "cash", "reason": "damaged"})
    r1 = refund("1").get_json()["data"]
    assert r1["status"] == "partially_refunded"
    assert api.get(f"/products/{p['id']}").get_json()["data"]["stock"] == "8.000"
    assert refund("5").status_code == 422  # more than sold
    r2 = refund("2").get_json()["data"]
    assert r2["status"] == "refunded" and r2["refundedTotal"] == r2["total"]
    assert api.get(f"/products/{p['id']}").get_json()["data"]["stock"] == "10.000"
    assert refund("1").status_code == 409  # already fully refunded


def test_receipt_contains_honest_notice_and_payments(shop):
    api, _, pa, _ = shop
    sid = sell(api, pa["id"], pay="card_manual", amount="120").get_json()["data"]["id"]
    r = api.get(f"/sales/{sid}/receipt").get_json()["data"]
    assert r["businessName"] == "Shop A" and r["payments"][0]["method"] == "card_manual"
    assert "does not process payments" in r["notice"]


def test_archived_product_cannot_be_sold(shop):
    api, _, pa, _ = shop
    api.post(f"/products/{pa['id']}/archive")
    assert sell(api, pa["id"]).status_code == 404


def test_sales_isolated_between_businesses(shop):
    a, b, pa, pb = shop
    assert sell(a, pb["id"]).status_code == 404  # cannot sell another business's product
    sid = sell(a, pa["id"]).get_json()["data"]["id"]
    assert b.get(f"/sales/{sid}").status_code == 404
    assert b.get(f"/sales/{sid}/receipt").status_code == 404
    assert b.post(f"/sales/{sid}/refund", {"items": [{"sale_item_id": 1, "quantity": "1"}], "method": "cash", "reason": "abc"}).status_code == 404
    assert b.get("/sales").get_json()["meta"]["total"] == 0
    assert b.get(f"/products/{pb['id']}").get_json()["data"]["stock"] == "20.000"


def test_cannot_use_other_business_customer(shop):
    a, b, pa, _ = shop
    cust_b = b.post("/customers", {"name": "Zed"}).get_json()["data"]["id"]
    assert sell(a, pa["id"], customer_id=cust_b).status_code == 404


def test_sale_notifies_managers_not_the_seller(app, shop):
    from app.models import Notification
    api, _, pa, _ = shop
    cashier = add_member(app, "a@example.com", "cashier", "c@example.com")
    sell(cashier, pa["id"])
    assert Notification.query.filter_by(kind="sale").count() == 1  # the owner; the cashier lacks report.read
