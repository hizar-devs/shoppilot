from app.extensions import db
from app.models import BusinessMembership, Notification


def notify_permission_holders(business_id: int, permission: str, kind: str, title: str, body: str | None = None,
                              exclude_user_id: int | None = None) -> None:
    for m in BusinessMembership.query.filter_by(business_id=business_id, is_active=True).all():
        if m.user_id != exclude_user_id and any(p.key == permission for p in m.role.permissions):
            db.session.add(Notification(business_id=business_id, user_id=m.user_id, kind=kind, title=title, body=body))
