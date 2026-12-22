from app.extensions import db
from app.models import AuditLog, User
from tests.conftest import GOOD_PW, Api, register


def test_register_creates_owner_session(api):
    r = register(api)
    assert r.status_code == 201
    d = r.get_json()["data"]
    assert d["business"]["role"] == "owner" and "sale.refund" in d["permissions"]
    assert api.get("/auth/me").status_code == 200


def test_password_is_hashed_with_argon2id(api, app):
    register(api)
    assert User.query.one().password_hash.startswith("$argon2id$")


def test_weak_and_duplicate_registration_rejected(api):
    assert register(api, password="short1").status_code == 422
    assert register(api, password="onlyletterslong").status_code == 422
    assert register(api).status_code == 201
    assert register(Api(api.c.application), business="Other").status_code == 409


def test_login_logout_cycle(api, app):
    register(api)
    other = Api(app)
    assert other.get("/auth/me").status_code == 401
    assert other.post("/auth/login", {"email": "OWNER@example.com", "password": GOOD_PW}).status_code == 200
    assert other.get("/auth/me").status_code == 200
    other.post("/auth/logout")
    assert other.get("/auth/me").status_code == 401


def test_wrong_password_and_unknown_email_look_identical(api, app):
    register(api)
    a = Api(app).post("/auth/login", {"email": "owner@example.com", "password": "Wrong-pass-123"})
    b = Api(app).post("/auth/login", {"email": "nobody@example.com", "password": "Wrong-pass-123"})
    assert a.status_code == b.status_code == 401
    assert a.get_json() == b.get_json()


def test_account_locks_after_repeated_failures(api, app):
    register(api)
    c = Api(app)
    for _ in range(5):
        assert c.post("/auth/login", {"email": "owner@example.com", "password": "bad-pass-1234"}).status_code == 401
    r = c.post("/auth/login", {"email": "owner@example.com", "password": GOOD_PW})
    assert r.status_code == 423  # even the right password is refused while locked


def test_ip_rate_limit(api, app):
    c = Api(app)
    codes = [c.post("/auth/login", {"email": f"u{i}@example.com", "password": "x" * 12}).status_code for i in range(35)]
    assert 429 in codes


def test_csrf_required_on_post(api):
    r = api.post("/auth/login", {"email": "a@example.com", "password": "x" * 12}, csrf=False)
    assert r.status_code == 403


def test_deactivated_user_is_cut_off_immediately(api, app):
    register(api)
    u = User.query.one()
    u.is_active = False
    db.session.commit()
    assert api.get("/auth/me").status_code == 401


def test_session_cookie_flags(api, app):
    r = register(api)
    cookie = r.headers.get("Set-Cookie", "")
    assert "HttpOnly" in cookie and "SameSite=Lax" in cookie


def test_security_headers(api):
    h = api.get("/health").headers
    assert h["X-Content-Type-Options"] == "nosniff" and h["X-Frame-Options"] == "DENY"
    assert "frame-ancestors 'none'" in h["Content-Security-Policy"]


def test_password_reset_flow(api, app):
    from app.services import mailer
    register(api)
    c = Api(app)
    assert c.post("/auth/password-reset/request", {"email": "ghost@example.com"}).status_code == 200
    assert mailer.outbox == []  # unknown address: same answer, nothing sent
    c.post("/auth/password-reset/request", {"email": "owner@example.com"})
    token = mailer.outbox[0]["body"].rsplit(": ", 1)[1]
    assert c.post("/auth/password-reset/confirm", {"token": token, "new_password": "weak"}).status_code == 422
    assert c.post("/auth/password-reset/confirm", {"token": token, "new_password": "Brand-new-pass-7"}).status_code == 200
    assert c.post("/auth/password-reset/confirm", {"token": token, "new_password": "Another-pass-77"}).status_code == 400  # single use
    assert Api(app).post("/auth/login", {"email": "owner@example.com", "password": "Brand-new-pass-7"}).status_code == 200


def test_change_password_requires_current(api):
    register(api)
    assert api.post("/auth/password", {"current_password": "nope-nope-1", "new_password": "Fresh-pass-1234"}).status_code == 403
    assert api.post("/auth/password", {"current_password": GOOD_PW, "new_password": "Fresh-pass-1234"}).status_code == 200


def test_audit_log_written(api):
    register(api)
    assert AuditLog.query.filter_by(action="auth.register").count() == 1


def test_unknown_fields_rejected(api):
    r = api.post("/auth/login", {"email": "a@example.com", "password": "x" * 12, "isAdmin": True})
    assert r.status_code == 422


def test_every_api_route_declares_access(app):
    missing = [r.rule for r in app.url_map.iter_rules()
               if r.rule.startswith("/api/") and not hasattr(app.view_functions[r.endpoint], "_access")]
    assert missing == []
