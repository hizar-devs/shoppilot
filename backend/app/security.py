"""Deny-by-default request guard, CSRF, rate limiting, current-user helpers and security headers.

Every /api route must declare how it is protected with one of the decorators below.
A route that declares nothing is rejected (403), so forgetting a decorator fails closed.
"""

import hmac
import secrets
import time
from collections import defaultdict, deque
from datetime import UTC, datetime, timedelta
from functools import wraps

from flask import current_app, g, request, session

from app.errors import ApiError
from app.extensions import db
from app.models import BusinessMembership, User

SAFE_METHODS = {"GET", "HEAD", "OPTIONS"}
SESSION_IDLE = timedelta(hours=2)
SESSION_ABSOLUTE = timedelta(hours=12)


# ---- route declarations ---------------------------------------------------
def public(fn):
    fn._access = ("public", None)
    return fn


def login_required(fn):
    """Any signed-in user, no business needed (e.g. profile, choosing a business)."""
    fn._access = ("login", None)
    return fn


def requires(permission: str):
    """Signed in, member of the active business, and holding `permission` there."""

    def deco(fn):
        fn._access = ("permission", permission)
        return fn

    return deco


def platform_admin_only(fn):
    fn._access = ("platform", None)
    return fn


# ---- rate limiting (in-memory; per process) --------------------------------
_hits: dict[str, deque] = defaultdict(deque)


def rate_limit(key: str, limit: int, window_seconds: int) -> None:
    if current_app.config.get("RATELIMIT_DISABLED"):
        return
    now = time.monotonic()
    q = _hits[key]
    while q and now - q[0] > window_seconds:
        q.popleft()
    if len(q) >= limit:
        raise ApiError("Too many requests. Please wait and try again.", 429)
    q.append(now)


def reset_rate_limits() -> None:
    _hits.clear()


# ---- session helpers -------------------------------------------------------
def start_session(user: User, business_id: int | None) -> None:
    session.clear()  # new session on login prevents fixation
    now = datetime.now(UTC).timestamp()
    session.update(user_id=user.id, business_id=business_id, csrf=secrets.token_urlsafe(32),
                   started=now, seen=now)
    session.permanent = False


def csrf_token() -> str:
    if "csrf" not in session:
        session["csrf"] = secrets.token_urlsafe(32)
    return session["csrf"]


def _session_expired() -> bool:
    now = datetime.now(UTC).timestamp()
    if now - session.get("started", 0) > SESSION_ABSOLUTE.total_seconds():
        return True
    if now - session.get("seen", 0) > SESSION_IDLE.total_seconds():
        return True
    session["seen"] = now
    return False


def current_user() -> User | None:
    return g.get("user")


def current_membership() -> BusinessMembership | None:
    return g.get("membership")


def current_business_id() -> int:
    """The only business id route code may use for tenant queries."""
    return g.membership.business_id


def has_permission(permission: str) -> bool:
    m = g.get("membership")
    return bool(m and any(p.key == permission for p in m.role.permissions))


# ---- the guard ---------------------------------------------------------------
def guard():
    if request.method == "OPTIONS" or not request.path.startswith("/api/"):
        return None
    view = current_app.view_functions.get(request.endpoint or "")
    access = getattr(view, "_access", None)
    if access is None:
        raise ApiError("Forbidden.", 403)  # fail closed: undeclared route

    # CSRF: every state-changing request needs the session's token in a header.
    if request.method not in SAFE_METHODS:
        sent = request.headers.get("X-CSRF-Token", "")
        if not sent or not hmac.compare_digest(sent, session.get("csrf", "")):
            raise ApiError("Missing or invalid CSRF token.", 403)

    kind, permission = access
    if kind == "public":
        return None

    user_id = session.get("user_id")
    if not user_id or _session_expired():
        session.clear()
        raise ApiError("Please sign in.", 401)
    user = db.session.get(User, user_id)
    if user is None or not user.is_active:  # deactivation takes effect on the very next request
        session.clear()
        raise ApiError("Please sign in.", 401)
    g.user = user

    if kind == "login":
        return None
    if kind == "platform":
        if not user.is_platform_admin:
            raise ApiError("Forbidden.", 403)
        return None

    membership = None
    if session.get("business_id"):
        membership = (BusinessMembership.query
                      .filter_by(user_id=user.id, business_id=session["business_id"], is_active=True).first())
    if membership is None or not membership.business.is_active:
        raise ApiError("No active business selected.", 403)
    g.membership = membership
    if permission and not has_permission(permission):
        raise ApiError("You do not have permission to do this.", 403)
    return None


def add_security_headers(response):
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["X-Frame-Options"] = "DENY"
    response.headers["Referrer-Policy"] = "no-referrer"
    response.headers["Content-Security-Policy"] = "default-src 'none'; frame-ancestors 'none'"
    response.headers["Cache-Control"] = "no-store"
    if current_app.config.get("APP_ENV") == "production":
        response.headers["Strict-Transport-Security"] = "max-age=31536000; includeSubDomains"
    return response


def init_security(app):
    app.config.update(SESSION_COOKIE_HTTPONLY=True, SESSION_COOKIE_SAMESITE="Lax",
                      SESSION_COOKIE_NAME="shoppilot_session")
    app.before_request(guard)
    app.after_request(add_security_headers)
