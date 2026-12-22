from decimal import Decimal

from pydantic import Field

from app import security
from app.extensions import db
from app.models import Business
from app.routes import api_v1
from app.docs import accepts
from app.security import requires
from app.services.audit import audit
from app.validation import Schema, parse


class BusinessIn(Schema):
    name: str = Field(min_length=2, max_length=120)
    currency: str = Field(pattern=r"^[A-Z]{3}$")
    default_tax_rate: Decimal = Field(ge=0, le=100, max_digits=5, decimal_places=2)
    allow_negative_stock: bool


def business_json(b: Business) -> dict:
    return {"id": b.id, "name": b.name, "currency": b.currency, "defaultTaxRate": str(b.default_tax_rate),
            "allowNegativeStock": b.allow_negative_stock}


@api_v1.get("/business")
@requires("business.settings")
def get_business():
    return {"success": True, "data": business_json(db.session.get(Business, security.current_business_id()))}


@api_v1.put("/business")
@requires("business.settings")
@accepts(BusinessIn)
def update_business():
    data = parse(BusinessIn)
    b = db.session.get(Business, security.current_business_id())
    b.name, b.currency = data.name, data.currency
    b.default_tax_rate, b.allow_negative_stock = data.default_tax_rate, data.allow_negative_stock
    audit("business.update", "business", b.id, data.model_dump(mode="json"))
    db.session.commit()
    return {"success": True, "data": business_json(b)}
