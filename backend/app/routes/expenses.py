from datetime import date
from decimal import Decimal

from flask import request
from pydantic import Field

from app import security
from app.errors import ApiError
from app.extensions import db
from app.models import Expense
from app.routes import api_v1
from app.docs import accepts
from app.security import requires
from app.serializers import expense_json
from app.services.audit import audit
from app.tenancy import paginate, tenant_get, tenant_query
from app.validation import Schema, parse


class ExpenseIn(Schema):
    category: str = Field(min_length=2, max_length=60)
    description: str | None = Field(default=None, max_length=1000)
    amount: Decimal = Field(gt=0, max_digits=12, decimal_places=2)
    expense_date: date


def parse_date(name: str):
    raw = request.args.get(name)
    if not raw:
        return None
    try:
        return date.fromisoformat(raw)
    except ValueError:
        raise ApiError(f"{name} must be a date like 2026-01-31.", 400)


@api_v1.get("/expenses")
@requires("expense.read")
def list_expenses():
    q = tenant_query(Expense)
    if (d := parse_date("from")): q = q.filter(Expense.expense_date >= d)
    if (d := parse_date("to")): q = q.filter(Expense.expense_date <= d)
    if request.args.get("category"): q = q.filter(Expense.category == request.args["category"])
    return paginate(q.order_by(Expense.expense_date.desc(), Expense.id.desc()), expense_json)


@api_v1.post("/expenses")
@requires("expense.write")
@accepts(ExpenseIn)
def create_expense():
    e = Expense(business_id=security.current_business_id(), created_by=security.current_user().id,
                **parse(ExpenseIn).model_dump())
    db.session.add(e)
    db.session.flush()
    audit("expense.create", "expense", e.id, {"amount": str(e.amount)})
    db.session.commit()
    return {"success": True, "data": expense_json(e)}, 201


@api_v1.put("/expenses/<int:expense_id>")
@requires("expense.write")
@accepts(ExpenseIn)
def update_expense(expense_id):
    e = tenant_get(Expense, expense_id, "Expense")
    for k, v in parse(ExpenseIn).model_dump().items():
        setattr(e, k, v)
    audit("expense.update", "expense", e.id)
    db.session.commit()
    return {"success": True, "data": expense_json(e)}
