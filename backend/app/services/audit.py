from flask import request, session

from app.extensions import db
from app.models import AuditLog


def audit(action: str, entity_type: str | None = None, entity_id=None, detail: dict | None = None,
          business_id: int | None = None, actor_id: int | None = None) -> None:
    """Add an audit row to the current transaction (committed with the caller's work)."""
    db.session.add(AuditLog(
        business_id=business_id if business_id is not None else session.get("business_id"),
        actor_user_id=actor_id if actor_id is not None else session.get("user_id"),
        action=action, entity_type=entity_type, entity_id=None if entity_id is None else str(entity_id),
        detail=detail, ip_address=(request.remote_addr or "")[:45] or None,
    ))
