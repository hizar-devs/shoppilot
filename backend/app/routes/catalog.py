from decimal import Decimal

from flask import request
from pydantic import Field
from sqlalchemy import or_
from sqlalchemy.exc import IntegrityError

from app import security
from app.errors import ApiError
from app.extensions import db
from app.models import Category, Inventory, Product
from app.routes import api_v1
from app.docs import accepts
from app.security import requires
from app.serializers import category_json, product_json
from app.services.audit import audit
from app.services.stock import apply_movement
from app.tenancy import like_escape, paginate, tenant_get, tenant_query
from app.validation import Schema, parse

MoneyField = dict(ge=0, max_digits=12, decimal_places=2)


class CategoryIn(Schema):
    name: str = Field(min_length=1, max_length=80)


class ProductIn(Schema):
    sku: str = Field(min_length=1, max_length=64)
    barcode: str | None = Field(default=None, max_length=64)
    name: str = Field(min_length=1, max_length=160)
    description: str | None = Field(default=None, max_length=2000)
    category_id: int | None = None
    purchase_price: Decimal = Field(**MoneyField)
    selling_price: Decimal = Field(**MoneyField)
    tax_rate: Decimal | None = Field(default=None, ge=0, le=100, max_digits=5, decimal_places=2)
    reorder_level: Decimal = Field(default=Decimal("0"), ge=0, max_digits=11, decimal_places=3)
    opening_stock: Decimal = Field(default=Decimal("0"), ge=0, max_digits=11, decimal_places=3)  # create only


def _commit_unique(message: str):
    try:
        db.session.commit()
    except IntegrityError:
        db.session.rollback()
        raise ApiError(message, 409)


def _check_category(category_id):
    if category_id is not None:
        tenant_get(Category, category_id, "Category")  # 404s for other businesses' categories


# ---- categories ------------------------------------------------------------------
@api_v1.get("/categories")
@requires("product.read")
def list_categories():
    return {"success": True, "data": [category_json(c) for c in tenant_query(Category).order_by(Category.name)]}


@api_v1.post("/categories")
@requires("category.write")
@accepts(CategoryIn)
def create_category():
    data = parse(CategoryIn)
    c = Category(business_id=security.current_business_id(), name=data.name)
    db.session.add(c)
    audit("category.create", "category", None, {"name": data.name})
    _commit_unique("A category with that name already exists.")
    return {"success": True, "data": category_json(c)}, 201


@api_v1.put("/categories/<int:category_id>")
@requires("category.write")
@accepts(CategoryIn)
def rename_category(category_id):
    c = tenant_get(Category, category_id, "Category")
    c.name = parse(CategoryIn).name
    audit("category.update", "category", c.id)
    _commit_unique("A category with that name already exists.")
    return {"success": True, "data": category_json(c)}


@api_v1.delete("/categories/<int:category_id>")
@requires("category.write")
def delete_category(category_id):
    c = tenant_get(Category, category_id, "Category")
    if tenant_query(Product).filter(Product.category_id == c.id).count():
        raise ApiError("This category still has products. Move or archive them first.", 409)
    db.session.delete(c)
    audit("category.delete", "category", c.id)
    db.session.commit()
    return {"success": True, "message": "Category deleted."}


# ---- products --------------------------------------------------------------------
@api_v1.get("/products")
@requires("product.read")
def list_products():
    q = tenant_query(Product)
    archived = request.args.get("archived", "false").lower() == "true"
    q = q.filter(Product.is_archived == archived)
    if request.args.get("category_id", "").isdigit():
        q = q.filter(Product.category_id == int(request.args["category_id"]))
    term = request.args.get("q", "").strip()
    if term:
        like = f"%{like_escape(term)}%"
        q = q.filter(or_(Product.name.ilike(like, escape="\\"), Product.sku.ilike(like, escape="\\"),
                         Product.barcode == term))
    return paginate(q.order_by(Product.name, Product.id), product_json)


@api_v1.get("/products/lookup")
@requires("product.read")
def lookup_product():
    """Exact barcode or SKU match: what a barcode scanner at the POS sends."""
    code = request.args.get("code", "").strip()
    p = (tenant_query(Product).filter(Product.is_archived.is_(False),
                                       or_(Product.barcode == code, Product.sku == code)).first()) if code else None
    if p is None:
        raise ApiError("No product with that code.", 404)
    return {"success": True, "data": product_json(p)}


@api_v1.get("/products/<int:product_id>")
@requires("product.read")
def get_product(product_id):
    return {"success": True, "data": product_json(tenant_get(Product, product_id, "Product"))}


@api_v1.post("/products")
@requires("product.write")
@accepts(ProductIn)
def create_product():
    data = parse(ProductIn)
    _check_category(data.category_id)
    p = Product(business_id=security.current_business_id(),
                **data.model_dump(exclude={"opening_stock"}))
    db.session.add(p)
    try:
        db.session.flush()
    except IntegrityError:
        db.session.rollback()
        raise ApiError("That SKU or barcode is already used by another product.", 409)
    db.session.add(Inventory(business_id=p.business_id, product_id=p.id, quantity=Decimal("0")))
    db.session.flush()
    if data.opening_stock > 0:
        apply_movement(p.id, data.opening_stock, "opening", note="Opening stock", user_id=security.current_user().id)
    audit("product.create", "product", p.id, {"sku": p.sku})
    db.session.commit()
    return {"success": True, "data": product_json(p)}, 201


@api_v1.put("/products/<int:product_id>")
@requires("product.write")
@accepts(ProductIn)
def update_product(product_id):
    data = parse(ProductIn)
    p = tenant_get(Product, product_id, "Product")
    _check_category(data.category_id)
    for k, v in data.model_dump(exclude={"opening_stock"}).items():
        setattr(p, k, v)
    audit("product.update", "product", p.id)
    _commit_unique("That SKU or barcode is already used by another product.")
    return {"success": True, "data": product_json(p)}


@api_v1.post("/products/<int:product_id>/archive")
@requires("product.write")
def archive_product(product_id):
    p = tenant_get(Product, product_id, "Product")
    p.is_archived = True
    audit("product.archive", "product", p.id)
    db.session.commit()
    return {"success": True, "data": product_json(p)}


@api_v1.post("/products/<int:product_id>/restore")
@requires("product.write")
def restore_product(product_id):
    p = tenant_get(Product, product_id, "Product")
    p.is_archived = False
    audit("product.restore", "product", p.id)
    db.session.commit()
    return {"success": True, "data": product_json(p)}
