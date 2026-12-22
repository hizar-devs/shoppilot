import hashlib
import re
import secrets
from datetime import UTC, datetime, timedelta

from flask import jsonify, session
from pydantic import EmailStr, Field, field_validator

from app import security
from app.errors import ApiError
from app.extensions import db
from app.models import Business, BusinessMembership, PasswordResetToken, Role, User
from app.routes import api_v1
from app.docs import accepts
from app.security import login_required, public, rate_limit
from app.services import passwords
from app.services.audit import audit
from app.services.mailer import send_email
from app.services.rbac import sync_roles_and_permissions
from app.validation import Schema, parse

MAX_FAILED, LOCK_MINUTES, RESET_MINUTES = 5, 15, 30


def _now() -> datetime:
    return datetime.now(UTC)


def _aware(dt: datetime | None) -> datetime | None:
    return dt.replace(tzinfo=UTC) if dt and dt.tzinfo is None else dt  # SQLite drops tzinfo


class Email(Schema):
    email: EmailStr

    @field_validator("email", mode="after")
    @classmethod
    def _lower(cls, v):
        return v.lower()


class RegisterIn(Email):
    full_name: str = Field(min_length=2, max_length=120)
    password: str = Field(max_length=128)
    business_name: str = Field(min_length=2, max_length=120)


class LoginIn(Email):
    password: str = Field(max_length=128)


class ResetConfirmIn(Schema):
    token: str = Field(min_length=20, max_length=200)
    new_password: str = Field(max_length=128)


class ChangePasswordIn(Schema):
    current_password: str = Field(max_length=128)
    new_password: str = Field(max_length=128)


class SwitchIn(Schema):
    business_id: int


def user_json(user: User) -> dict:
    return {"id": user.id, "email": user.email, "fullName": user.full_name, "isPlatformAdmin": user.is_platform_admin}


def session_json(user: User) -> dict:
    memberships = (BusinessMembership.query.filter_by(user_id=user.id, is_active=True).all())
    active = None
    perms: list[str] = []
    for m in memberships:
        if m.business_id == session.get("business_id"):
            active = {"id": m.business.id, "name": m.business.name, "role": m.role.key, "currency": m.business.currency}
            perms = sorted(p.key for p in m.role.permissions)
    return {"user": user_json(user), "business": active, "permissions": perms,
            "businesses": [{"id": m.business.id, "name": m.business.name, "role": m.role.key}
                           for m in memberships if m.business.is_active]}


def _slug(name: str) -> str:
    base = re.sub(r"[^a-z0-9]+", "-", name.lower()).strip("-")[:40] or "business"
    slug = base
    while Business.query.filter_by(slug=slug).first():
        slug = f"{base}-{secrets.token_hex(2)}"
    return slug


def _first_business(user: User) -> int | None:
    for m in BusinessMembership.query.filter_by(user_id=user.id, is_active=True).order_by(BusinessMembership.id):
        if m.business.is_active:
            return m.business_id
    return None


@api_v1.get("/auth/csrf")
@public
def csrf():
    return {"success": True, "csrfToken": security.csrf_token()}


@api_v1.post("/auth/register")
@public
@accepts(RegisterIn)
def register():
    rate_limit(f"register:{_ip()}", 10, 3600)
    data = parse(RegisterIn)
    problem = passwords.password_problem(data.password, data.email)
    if problem:
        raise ApiError("Please correct the highlighted fields.", 422, {"password": problem})
    if User.query.filter_by(email=data.email).first():
        raise ApiError("That email is already registered.", 409, {"email": "Already registered."})
    sync_roles_and_permissions()
    user = User(email=data.email, full_name=data.full_name, password_hash=passwords.hash_password(data.password))
    business = Business(name=data.business_name, slug=_slug(data.business_name))
    db.session.add_all([user, business])
    db.session.flush()
    owner = Role.query.filter_by(key="owner").one()
    db.session.add(BusinessMembership(business_id=business.id, user_id=user.id, role_id=owner.id))
    audit("auth.register", "user", user.id, business_id=business.id, actor_id=user.id)
    db.session.commit()
    security.start_session(user, business.id)
    return jsonify({"success": True, "data": session_json(user), "csrfToken": session["csrf"]}), 201


def _ip() -> str:
    from flask import request
    return request.remote_addr or "unknown"


@api_v1.post("/auth/login")
@public
@accepts(LoginIn)
def login():
    rate_limit(f"login-ip:{_ip()}", 30, 300)
    data = parse(LoginIn)
    rate_limit(f"login-email:{data.email}", 10, 300)
    user = User.query.filter_by(email=data.email).first()
    generic = ApiError("Incorrect email or password.", 401)
    locked_until = _aware(user.locked_until) if user else None
    if user and locked_until and locked_until > _now():
        passwords.verify_password(None, data.password)  # keep timing similar
        raise ApiError("This account is temporarily locked. Try again later.", 423)
    ok = passwords.verify_password(user.password_hash if user else None, data.password)
    if not user or not ok or not user.is_active:
        if user and not ok:
            user.failed_logins += 1
            if user.failed_logins >= MAX_FAILED:
                user.locked_until = _now() + timedelta(minutes=LOCK_MINUTES)
                user.failed_logins = 0
                audit("auth.locked", "user", user.id, actor_id=user.id, business_id=None)
            db.session.commit()
        raise generic
    user.failed_logins, user.locked_until, user.last_login_at = 0, None, _now()
    if passwords.needs_rehash(user.password_hash):
        user.password_hash = passwords.hash_password(data.password)
    audit("auth.login", "user", user.id, actor_id=user.id, business_id=_first_business(user))
    db.session.commit()
    security.start_session(user, _first_business(user))
    return {"success": True, "data": session_json(user), "csrfToken": session["csrf"]}


@api_v1.post("/auth/logout")
@public
def logout():
    session.clear()
    return {"success": True, "message": "Signed out."}


@api_v1.get("/auth/me")
@login_required
def me():
    return {"success": True, "data": session_json(security.current_user()), "csrfToken": security.csrf_token()}


@api_v1.post("/auth/switch-business")
@login_required
@accepts(SwitchIn)
def switch_business():
    data = parse(SwitchIn)
    user = security.current_user()
    m = BusinessMembership.query.filter_by(user_id=user.id, business_id=data.business_id, is_active=True).first()
    if not m or not m.business.is_active:
        raise ApiError("You are not a member of that business.", 403)
    session["business_id"] = m.business_id
    return {"success": True, "data": session_json(user)}


@api_v1.post("/auth/password")
@login_required
@accepts(ChangePasswordIn)
def change_password():
    data = parse(ChangePasswordIn)
    user = security.current_user()
    if not passwords.verify_password(user.password_hash, data.current_password):
        raise ApiError("Current password is incorrect.", 403)
    problem = passwords.password_problem(data.new_password, user.email)
    if problem:
        raise ApiError("Please correct the highlighted fields.", 422, {"newPassword": problem})
    user.password_hash = passwords.hash_password(data.new_password)
    audit("auth.password_changed", "user", user.id)
    db.session.commit()
    return {"success": True, "message": "Password updated."}


@api_v1.post("/auth/password-reset/request")
@public
@accepts(Email)
def reset_request():
    rate_limit(f"reset-ip:{_ip()}", 10, 3600)
    data = parse(Email)
    user = User.query.filter_by(email=data.email).first()
    if user and user.is_active:
        token = secrets.token_urlsafe(32)
        db.session.add(PasswordResetToken(user_id=user.id, token_hash=hashlib.sha256(token.encode()).hexdigest(),
                                          expires_at=_now() + timedelta(minutes=RESET_MINUTES)))
        audit("auth.reset_requested", "user", user.id, actor_id=user.id, business_id=None)
        db.session.commit()
        send_email(user.email, "Reset your ShopPilot password",
                   f"Use this one-time code within {RESET_MINUTES} minutes: {token}")
    # Same answer whether or not the account exists, so emails can't be probed.
    return {"success": True, "message": "If that email is registered, a reset code has been sent."}


@api_v1.post("/auth/password-reset/confirm")
@public
@accepts(ResetConfirmIn)
def reset_confirm():
    rate_limit(f"reset-confirm:{_ip()}", 20, 3600)
    data = parse(ResetConfirmIn)
    row = PasswordResetToken.query.filter_by(token_hash=hashlib.sha256(data.token.encode()).hexdigest()).first()
    expires = _aware(row.expires_at) if row else None
    if not row or row.used_at or expires < _now():
        raise ApiError("That reset code is invalid or has expired.", 400)
    user = db.session.get(User, row.user_id)
    problem = passwords.password_problem(data.new_password, user.email)
    if problem:
        raise ApiError("Please correct the highlighted fields.", 422, {"newPassword": problem})
    user.password_hash = passwords.hash_password(data.new_password)
    user.failed_logins, user.locked_until = 0, None
    row.used_at = _now()
    audit("auth.password_reset", "user", user.id, actor_id=user.id, business_id=None)
    db.session.commit()
    return {"success": True, "message": "Password updated. You can sign in now."}
