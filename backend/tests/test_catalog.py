from decimal import Decimal

import pytest

from app.extensions import db
from app.models import Business, StockMovement
from tests.conftest import PRODUCT, Api, add_member, register


def test_create_product_with_opening_stock_writes_ledger(shop):
    api, _, pa, _ = shop
    assert pa["stock"] == "20.000" and pa["sellingPrice"] == "60.00"
    m = StockMovement.query.filter_by(product_id=pa["id"]).one()
    assert m.movement_type == "opening" and m.quantity_after == Decimal("20")


def test_duplicate_sku_and_barcode_rejected_within_business_only(shop):
    api, b, *_ = shop
    assert api.post("/products", PRODUCT).status_code == 409
    assert b.post("/products", {**PRODUCT, "sku": "COLA-1"}).status_code == 201  # other business: fine
    assert api.post("/products", {**PRODUCT, "sku": "X", "barcode": "123"}).status_code == 201
    assert api.post("/products", {**PRODUCT, "sku": "Y", "barcode": "123"}).status_code == 409


def test_money_validation(shop):
    api, *_ = shop
    assert api.post("/products", {**PRODUCT, "sku": "N", "selling_price": "-1"}).status_code == 422
    assert api.post("/products", {**PRODUCT, "sku": "N", "selling_price": "1.234"}).status_code == 422
    assert api.post("/products", {**PRODUCT, "sku": "N", "selling_price": "abc"}).status_code == 422


def test_search_filter_pagination_and_like_escaping(shop):
    api, *_ = shop
    for i in range(25):
        api.post("/products", {**PRODUCT, "sku": f"P{i:02}", "name": f"Widget {i}", "opening_stock": "0"})
    api.post("/products", {**PRODUCT, "sku": "PCT", "name": "100% Juice", "opening_stock": "0"})
    r = api.get("/products?per_page=10&page=2").get_json()
    assert len(r["data"]) == 10 and r["meta"]["total"] == 27 and r["meta"]["pages"] == 3
    assert api.get("/products?q=widget 1").get_json()["meta"]["total"] == 11  # 1, 10-19
    assert api.get("/products?q=%25").get_json()["meta"]["total"] == 1  # a literal %, not a wildcard
    assert api.get("/products?q=x'; DROP TABLE products;--").get_json()["meta"]["total"] == 0
    assert api.get("/products?page=abc").status_code == 400


def test_barcode_lookup(shop):
    api, *_ = shop
    api.post("/products", {**PRODUCT, "sku": "BC", "barcode": "6291041500213"})
    assert api.get("/products/lookup?code=6291041500213").get_json()["data"]["sku"] == "BC"
    assert api.get("/products/lookup?code=nope").status_code == 404


def test_archive_hides_product_and_restore_brings_it_back(shop):
    api, _, pa, _ = shop
    assert api.post(f"/products/{pa['id']}/archive").status_code == 200
    assert api.get("/products").get_json()["meta"]["total"] == 0
    assert api.get("/products?archived=true").get_json()["meta"]["total"] == 1
    api.post(f"/products/{pa['id']}/restore")
    assert api.get("/products").get_json()["meta"]["total"] == 1


def test_stock_adjustment_by_change_and_by_count(shop):
    api, _, pa, _ = shop
    r = api.post(f"/inventory/{pa['id']}/adjust", {"change": "-3", "note": "damaged"}).get_json()["data"]
    assert r["stock"] == "17.000"
    r = api.post(f"/inventory/{pa['id']}/adjust", {"set_to": "30", "note": "recount"}).get_json()["data"]
    assert r["stock"] == "30.000"
    assert api.post(f"/inventory/{pa['id']}/adjust", {"change": "1", "set_to": "2", "note": "both"}).status_code == 422
    assert api.post(f"/inventory/{pa['id']}/adjust", {"change": "1"}).status_code == 422  # reason required
    moves = api.get(f"/inventory/movements?product_id={pa['id']}").get_json()["data"]
    assert [m["after"] for m in moves] == ["30.000", "17.000", "20.000"]


def test_negative_stock_blocked_unless_business_allows(shop, app):
    api, _, pa, _ = shop
    r = api.post(f"/inventory/{pa['id']}/adjust", {"change": "-21", "note": "too many"})
    assert r.status_code == 409
    assert api.get(f"/products/{pa['id']}").get_json()["data"]["stock"] == "20.000"  # unchanged
    api.put("/business", {"name": "Shop A", "currency": "PKR", "default_tax_rate": "0", "allow_negative_stock": True})
    assert api.post(f"/inventory/{pa['id']}/adjust", {"change": "-21", "note": "backorder"}).status_code == 200


def test_low_stock_flag_filter_and_notification(shop):
    from app.models import Notification
    api, _, pa, _ = shop
    assert api.get("/inventory?low_stock=true").get_json()["meta"]["total"] == 0
    api.post(f"/inventory/{pa['id']}/adjust", {"change": "-16", "note": "sold out soon"})
    assert api.get("/inventory?low_stock=true").get_json()["meta"]["total"] == 1
    assert Notification.query.filter_by(kind="low_stock").count() == 1
    api.post(f"/inventory/{pa['id']}/adjust", {"change": "-1", "note": "another"})
    assert Notification.query.filter_by(kind="low_stock").count() == 1  # no repeat spam


def test_inventory_valuation_uses_decimal(shop):
    api, *_ = shop
    api.post("/products", {**PRODUCT, "sku": "V", "purchase_price": "0.10", "opening_stock": "3"})
    assert api.get("/inventory/valuation").get_json()["data"]["stockValue"] == "800.30"  # 20*40 + 3*0.10


def test_category_rules(shop):
    api, *_ = shop
    cid = api.post("/categories", {"name": "Drinks"}).get_json()["data"]["id"]
    assert api.post("/categories", {"name": "Drinks"}).status_code == 409
    api.post("/products", {**PRODUCT, "sku": "C", "category_id": cid, "opening_stock": "0"})
    assert api.delete(f"/categories/{cid}").status_code == 409  # still has a product


# ---- tenant isolation: business A must never see or change business B ---------------
def test_other_business_records_look_like_missing(shop):
    a, b, pa, pb = shop
    assert a.get(f"/products/{pb['id']}").status_code == 404
    assert a.put(f"/products/{pb['id']}", {**PRODUCT, "sku": "HACK"}).status_code == 404
    assert a.post(f"/products/{pb['id']}/archive").status_code == 404
    assert a.post(f"/inventory/{pb['id']}/adjust", {"change": "-5", "note": "steal"}).status_code == 404
    assert b.get(f"/products/{pb['id']}").get_json()["data"]["stock"] == "20.000"
    assert [p["id"] for p in a.get("/products").get_json()["data"]] == [pa["id"]]
    assert a.get(f"/inventory/movements?product_id={pb['id']}").get_json()["meta"]["total"] == 0


def test_cannot_attach_product_to_other_business_category(shop):
    a, b, *_ = shop
    cat_b = b.post("/categories", {"name": "Secret"}).get_json()["data"]["id"]
    assert a.post("/products", {**PRODUCT, "sku": "Z", "category_id": cat_b}).status_code == 404
    assert a.put(f"/categories/{cat_b}", {"name": "x"}).status_code == 404
    assert a.delete(f"/categories/{cat_b}").status_code == 404
    assert a.get("/categories").get_json()["data"] == []


def test_business_id_in_body_is_ignored_or_rejected(shop):
    a, _, _, pb = shop
    r = a.post("/products", {**PRODUCT, "sku": "Q", "business_id": 2})
    assert r.status_code == 422  # unknown field


# ---- permissions on the backend -------------------------------------------------------
def test_cashier_can_read_but_not_manage_catalog(app, shop):
    a, *_ = shop
    cashier = add_member(app, "a@example.com", "cashier", "cash@example.com")
    assert cashier.get("/products").status_code == 200
    assert cashier.post("/products", {**PRODUCT, "sku": "N"}).status_code == 403
    assert cashier.post("/inventory/1/adjust", {"change": "1", "note": "nope"}).status_code == 403
    assert cashier.get("/business").status_code == 403
    assert cashier.get("/inventory/movements").status_code == 403


def test_inventory_manager_can_adjust_but_not_change_settings(app, shop):
    a, _, pa, _ = shop
    im = add_member(app, "a@example.com", "inventory_manager", "inv@example.com")
    assert im.post(f"/inventory/{pa['id']}/adjust", {"change": "2", "note": "found"}).status_code == 200
    assert im.put("/business", {"name": "X", "currency": "PKR", "default_tax_rate": "0",
                                "allow_negative_stock": True}).status_code == 403


def test_signed_out_user_blocked_everywhere(app, shop):
    anon = Api(app)
    for url in ("/products", "/categories", "/inventory", "/inventory/valuation", "/business"):
        assert anon.get(url).status_code == 401


def test_business_settings_validation(shop):
    api, *_ = shop
    bad = {"name": "A", "currency": "pkr", "default_tax_rate": "150", "allow_negative_stock": False}
    assert api.put("/business", bad).status_code == 422
