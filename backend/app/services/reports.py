"""Financial figures, computed from real rows with Decimal arithmetic.

Definitions (also shown in the UI):
  Revenue       net sales excluding tax, after discounts and refunds
  COGS          cost price at the time of sale x quantity actually kept
  Gross profit  Revenue - COGS
  Expenses      recorded operating expenses (rent, wages, utilities ...)
  Net profit    Gross profit - Expenses
Tax collected is reported separately; it is not revenue.
"""

from collections import defaultdict
from datetime import date, datetime, time, UTC
from decimal import Decimal

from sqlalchemy import func

from app.extensions import db
from app.models import Expense, Sale, SaleItem
from app.services.money import q2

ZERO = Decimal("0.00")


def _bounds(start: date | None, end: date | None):
    lo = datetime.combine(start, time.min, UTC) if start else None
    hi = datetime.combine(end, time.max, UTC) if end else None
    return lo, hi


def _sale_rows(business_id, start, end):
    lo, hi = _bounds(start, end)
    q = (db.session.query(Sale, SaleItem).join(SaleItem, (SaleItem.sale_id == Sale.id) & (SaleItem.business_id == Sale.business_id))
         .filter(Sale.business_id == business_id, Sale.status != "void"))
    if lo: q = q.filter(Sale.created_at >= lo)
    if hi: q = q.filter(Sale.created_at <= hi)
    return q


def summary(business_id: int, start: date | None = None, end: date | None = None, by_day: bool = False) -> dict:
    revenue = cogs = tax = discounts = ZERO
    sales_ids: set[int] = set()
    days: dict[str, dict] = defaultdict(lambda: {"revenue": ZERO, "grossProfit": ZERO, "expenses": ZERO})
    for sale, item in _sale_rows(business_id, start, end):
        kept = item.quantity - item.returned_quantity
        share = kept / item.quantity
        net = q2((item.line_total - item.tax) * share)
        cost = q2(item.unit_cost * kept)
        revenue += net; cogs += cost
        tax += q2(item.tax * share); discounts += q2(item.discount * share)
        sales_ids.add(sale.id)
        day = days[sale.created_at.date().isoformat()]
        day["revenue"] += net; day["grossProfit"] += net - cost
    exp_q = db.session.query(Expense.expense_date, Expense.category, Expense.amount).filter(Expense.business_id == business_id)
    if start: exp_q = exp_q.filter(Expense.expense_date >= start)
    if end: exp_q = exp_q.filter(Expense.expense_date <= end)
    expenses = ZERO
    by_category: dict[str, Decimal] = defaultdict(lambda: ZERO)
    for d, cat, amt in exp_q:
        expenses += amt; by_category[cat] += amt
        days[d.isoformat()]["expenses"] += amt
    gross = revenue - cogs
    out = {"revenue": revenue, "costOfGoodsSold": cogs, "grossProfit": gross, "expenses": expenses,
           "netProfit": gross - expenses, "taxCollected": tax, "discountsGiven": discounts,
           "salesCount": len(sales_ids),
           "expensesByCategory": {k: v for k, v in sorted(by_category.items())}}
    if by_day:
        out["days"] = [{"date": k, **v} for k, v in sorted(days.items())]
    return out


def outstanding_receivables(business_id: int) -> Decimal:
    return db.session.query(func.coalesce(func.sum(Sale.total - Sale.amount_paid), 0)).filter(
        Sale.business_id == business_id, Sale.status != "void").scalar() or ZERO
