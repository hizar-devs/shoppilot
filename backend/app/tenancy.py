"""The only way route code should touch business-owned data."""

from flask import request

from app.errors import ApiError
from app.extensions import db
from app.security import current_business_id


def tenant_query(model):
    """Query restricted to the signed-in user's active business. Always start from this."""
    return model.query.filter(model.business_id == current_business_id())


def tenant_get(model, obj_id, what: str = "Record"):
    """Fetch by id inside the business; another business's id is indistinguishable from a missing one (404)."""
    obj = tenant_query(model).filter(model.id == obj_id).first()
    if obj is None:
        raise ApiError(f"{what} not found.", 404)
    return obj


def paginate(query, serializer, max_per_page: int = 100):
    try:
        page = max(int(request.args.get("page", 1)), 1)
        per_page = min(max(int(request.args.get("per_page", 20)), 1), max_per_page)
    except ValueError:
        raise ApiError("page and per_page must be numbers.", 400)
    total = query.count()
    rows = query.limit(per_page).offset((page - 1) * per_page).all()
    return {"success": True, "data": [serializer(r) for r in rows],
            "meta": {"page": page, "perPage": per_page, "total": total, "pages": -(-total // per_page)}}


def like_escape(text: str) -> str:
    return text.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")
