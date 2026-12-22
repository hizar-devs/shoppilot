from flask import request
from pydantic import EmailStr, Field
from sqlalchemy import func, or_

from app import security
from app.errors import ApiError
from app.extensions import db
from app.models import Customer, Sale, Supplier
from app.routes import api_v1
from app.docs import accepts
from app.security import requires
from app.serializers import money, party_json
from app.services.audit import audit
from app.tenancy import like_escape, paginate, tenant_get, tenant_query
from app.validation import Schema, parse


class PartyIn(Schema):
    name: str = Field(min_length=2, max_length=120)
    phone: str | None = Field(default=None, max_length=30)
    email: EmailStr | None = None
    address: str | None = Field(default=None, max_length=255)
    is_active: bool = True


class SupplierIn(PartyIn):
    contact_person: str | None = Field(default=None, max_length=120)


def _search(model, q):
    term = request.args.get("q", "").strip()
    if term:
        like = f"%{like_escape(term)}%"
        q = q.filter(or_(model.name.ilike(like, escape="\\"), model.phone.ilike(like, escape="\\")))
    if request.args.get("active") in ("true", "false"):
        q = q.filter(model.is_active.is_(request.args["active"] == "true"))
    return q


def customer_balance(customer_id: int) -> str:
    owed = (db.session.query(func.coalesce(func.sum(Sale.total - Sale.amount_paid), 0))
            .filter(Sale.business_id == security.current_business_id(), Sale.customer_id == customer_id,
                    Sale.status != "void").scalar())
    return money(owed)


# ---- customers -----------------------------------------------------------------------
@api_v1.get("/customers")
@requires("customer.read")
def list_customers():
    return paginate(_search(Customer, tenant_query(Customer)).order_by(Customer.name, Customer.id), party_json)


@api_v1.get("/customers/<int:customer_id>")
@requires("customer.read")
def get_customer(customer_id):
    c = tenant_get(Customer, customer_id, "Customer")
    sales = tenant_query(Sale).filter(Sale.customer_id == c.id).order_by(Sale.id.desc()).limit(20).all()
    from app.serializers import sale_json
    return {"success": True, "data": party_json(c, {"outstandingBalance": customer_balance(c.id),
                                                    "recentSales": [sale_json(s) for s in sales]})}


@api_v1.post("/customers")
@requires("customer.write")
@accepts(PartyIn)
def create_customer():
    d = parse(PartyIn)
    c = Customer(business_id=security.current_business_id(), **d.model_dump())
    db.session.add(c)
    db.session.flush()
    audit("customer.create", "customer", c.id)
    db.session.commit()
    return {"success": True, "data": party_json(c)}, 201


@api_v1.put("/customers/<int:customer_id>")
@requires("customer.write")
@accepts(PartyIn)
def update_customer(customer_id):
    c = tenant_get(Customer, customer_id, "Customer")
    for k, v in parse(PartyIn).model_dump().items():
        setattr(c, k, v)
    audit("customer.update", "customer", c.id)
    db.session.commit()
    return {"success": True, "data": party_json(c)}


# ---- suppliers -----------------------------------------------------------------------
@api_v1.get("/suppliers")
@requires("supplier.read")
def list_suppliers():
    return paginate(_search(Supplier, tenant_query(Supplier)).order_by(Supplier.name, Supplier.id), party_json)


@api_v1.get("/suppliers/<int:supplier_id>")
@requires("supplier.read")
def get_supplier(supplier_id):
    return {"success": True, "data": party_json(tenant_get(Supplier, supplier_id, "Supplier"))}


@api_v1.post("/suppliers")
@requires("supplier.write")
@accepts(SupplierIn)
def create_supplier():
    s = Supplier(business_id=security.current_business_id(), **parse(SupplierIn).model_dump())
    db.session.add(s)
    db.session.flush()
    audit("supplier.create", "supplier", s.id)
    db.session.commit()
    return {"success": True, "data": party_json(s)}, 201


@api_v1.put("/suppliers/<int:supplier_id>")
@requires("supplier.write")
@accepts(SupplierIn)
def update_supplier(supplier_id):
    s = tenant_get(Supplier, supplier_id, "Supplier")
    for k, v in parse(SupplierIn).model_dump().items():
        setattr(s, k, v)
    audit("supplier.update", "supplier", s.id)
    db.session.commit()
    return {"success": True, "data": party_json(s)}
