from flask import request
from pydantic import EmailStr, Field

from app import security
from app.errors import ApiError
from app.extensions import db
from app.models import Business, BusinessMembership, Notification, Role, User
from app.routes import api_v1
from app.docs import accepts
from app.security import platform_admin_only, requires
from app.serializers import notification_json
from app.services import passwords
from app.services.audit import audit
from app.services.notify import notify_permission_holders
from app.services.rbac import sync_roles_and_permissions
from app.tenancy import paginate, tenant_query
from app.validation import Schema, parse


class EmployeeIn(Schema):
    email: EmailStr
    full_name: str = Field(min_length=2, max_length=120)
    password: str = Field(max_length=128)
    role: str = Field(pattern="^(owner|manager|cashier|inventory_manager)$")


class EmployeeUpdate(Schema):
    role: str = Field(pattern="^(owner|manager|cashier|inventory_manager)$")
    is_active: bool


class AnnounceIn(Schema):
    title: str = Field(min_length=3, max_length=160)
    body: str | None = Field(default=None, max_length=500)


def employee_json(m: BusinessMembership) -> dict:
    return {"id": m.id, "userId": m.user_id, "email": m.user.email, "fullName": m.user.full_name,
            "role": m.role.key, "isActive": m.is_active, "lastLoginAt": m.user.last_login_at.isoformat() if m.user.last_login_at else None}


def _owner_count(business_id: int) -> int:
    owner = Role.query.filter_by(key="owner").one()
    return BusinessMembership.query.filter_by(business_id=business_id, role_id=owner.id, is_active=True).count()


@api_v1.get("/employees")
@requires("employee.read")
def list_employees():
    q = BusinessMembership.query.filter_by(business_id=security.current_business_id()).order_by(BusinessMembership.id)
    return paginate(q, employee_json)


@api_v1.post("/employees")
@requires("employee.write")
@accepts(EmployeeIn)
def add_employee():
    d = parse(EmployeeIn)
    email = d.email.lower()
    problem = passwords.password_problem(d.password, email)
    if problem:
        raise ApiError("Please correct the highlighted fields.", 422, {"password": problem})
    if User.query.filter_by(email=email).first():
        raise ApiError("That email already has a ShopPilot account.", 409, {"email": "Already registered."})
    sync_roles_and_permissions()
    user = User(email=email, full_name=d.full_name, password_hash=passwords.hash_password(d.password))
    db.session.add(user)
    db.session.flush()
    m = BusinessMembership(business_id=security.current_business_id(), user_id=user.id,
                           role_id=Role.query.filter_by(key=d.role).one().id)
    db.session.add(m)
    db.session.flush()
    audit("employee.create", "user", user.id, {"role": d.role})
    db.session.commit()
    return {"success": True, "data": employee_json(m)}, 201


@api_v1.put("/employees/<int:membership_id>")
@requires("employee.write")
@accepts(EmployeeUpdate)
def update_employee(membership_id):
    d = parse(EmployeeUpdate)
    m = BusinessMembership.query.filter_by(id=membership_id, business_id=security.current_business_id()).first()
    if m is None:
        raise ApiError("Employee not found.", 404)
    me = security.current_user()
    was_owner = m.role.key == "owner" and m.is_active
    if m.user_id == me.id and (not d.is_active or d.role != m.role.key):
        raise ApiError("You cannot change your own role or deactivate yourself.", 409)
    if was_owner and (not d.is_active or d.role != "owner") and _owner_count(m.business_id) <= 1:
        raise ApiError("A business must keep at least one active owner.", 409)
    m.role = Role.query.filter_by(key=d.role).one()
    m.is_active = d.is_active
    audit("employee.update", "user", m.user_id, {"role": d.role, "active": d.is_active})
    db.session.commit()
    return {"success": True, "data": employee_json(m)}


@api_v1.get("/employees/<int:membership_id>/activity")
@requires("employee.read")
def employee_activity(membership_id):
    from app.models import AuditLog
    m = BusinessMembership.query.filter_by(id=membership_id, business_id=security.current_business_id()).first()
    if m is None:
        raise ApiError("Employee not found.", 404)
    q = AuditLog.query.filter_by(business_id=m.business_id, actor_user_id=m.user_id).order_by(AuditLog.id.desc())
    return paginate(q, lambda a: {"id": a.id, "action": a.action, "entityType": a.entity_type,
                                  "entityId": a.entity_id, "createdAt": a.created_at.isoformat()})


@api_v1.get("/audit-logs")
@requires("audit.read")
def audit_logs():
    from app.models import AuditLog
    q = AuditLog.query.filter_by(business_id=security.current_business_id()).order_by(AuditLog.id.desc())
    return paginate(q, lambda a: {"id": a.id, "actorUserId": a.actor_user_id, "action": a.action,
                                  "entityType": a.entity_type, "entityId": a.entity_id, "detail": a.detail,
                                  "createdAt": a.created_at.isoformat()})


# ---- notifications ---------------------------------------------------------------------
@api_v1.get("/notifications")
@requires("notification.read")
def list_notifications():
    q = tenant_query(Notification).filter(Notification.user_id == security.current_user().id)
    if request.args.get("unread") == "true":
        q = q.filter(Notification.is_read.is_(False))
    return paginate(q.order_by(Notification.id.desc()), notification_json)


@api_v1.post("/notifications/<int:notification_id>/read")
@requires("notification.read")
def mark_read(notification_id):
    n = tenant_query(Notification).filter(Notification.id == notification_id,
                                          Notification.user_id == security.current_user().id).first()
    if n is None:
        raise ApiError("Notification not found.", 404)
    n.is_read = True
    db.session.commit()
    return {"success": True, "data": notification_json(n)}


@api_v1.post("/notifications/read-all")
@requires("notification.read")
def mark_all_read():
    tenant_query(Notification).filter(Notification.user_id == security.current_user().id,
                                      Notification.is_read.is_(False)).update({"is_read": True})
    db.session.commit()
    return {"success": True, "message": "All notifications marked as read."}


@api_v1.post("/announcements")
@requires("announcement.write")
@accepts(AnnounceIn)
def announce():
    d = parse(AnnounceIn)
    notify_permission_holders(security.current_business_id(), "notification.read", "announcement", d.title, d.body)
    audit("announcement.send", None, None, {"title": d.title})
    db.session.commit()
    return {"success": True, "message": "Announcement sent."}, 201


# ---- platform super admin ---------------------------------------------------------------
@api_v1.get("/admin/businesses")
@platform_admin_only
def admin_businesses():
    return paginate(Business.query.order_by(Business.id), lambda b: {"id": b.id, "name": b.name, "slug": b.slug,
                                                                      "isActive": b.is_active})


@api_v1.post("/admin/businesses/<int:business_id>/<action>")
@platform_admin_only
def admin_business_state(business_id, action):
    if action not in ("activate", "deactivate"):
        raise ApiError("Unknown action.", 404)
    b = db.session.get(Business, business_id)
    if b is None:
        raise ApiError("Business not found.", 404)
    b.is_active = action == "activate"
    audit(f"platform.business_{action}", "business", b.id, business_id=b.id)
    db.session.commit()
    return {"success": True, "data": {"id": b.id, "isActive": b.is_active}}
