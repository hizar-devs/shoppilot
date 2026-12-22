import pytest
from sqlalchemy import event
from sqlalchemy.engine import Engine

from app import create_app
from app.extensions import db


@event.listens_for(Engine, "connect")
def _sqlite_fk_on(dbapi_connection, _):  # SQLite ignores foreign keys unless asked
    if dbapi_connection.__class__.__module__.startswith("sqlite3"):
        dbapi_connection.execute("PRAGMA foreign_keys=ON")


@pytest.fixture()
def app():
    app = create_app("testing")
    with app.app_context():
        db.drop_all()
        db.create_all()
        yield app
        db.session.remove()
        db.drop_all()


@pytest.fixture()
def two_businesses(app):
    from app.models import Business, Category, Product, User

    a, b = Business(name="Shop A", slug="shop-a"), Business(name="Shop B", slug="shop-b")
    u = User(email="o@example.com", full_name="Owner", password_hash="x")
    db.session.add_all([a, b, u])
    db.session.flush()
    cat_b = Category(business_id=b.id, name="Drinks")
    db.session.add(cat_b)
    db.session.flush()
    return a, b, u, cat_b


from app import security  # noqa: E402
from app.services import mailer  # noqa: E402


@pytest.fixture(autouse=True)
def _clean_state():
    security.reset_rate_limits()
    mailer.outbox.clear()


class Api:
    """Test client that behaves like the browser app: keeps cookies and sends the CSRF header."""

    def __init__(self, app):
        self.c = app.test_client()
        self.csrf = None

    def _token(self):
        if not self.csrf:
            self.csrf = self.c.get("/api/v1/auth/csrf").get_json()["csrfToken"]
        return self.csrf

    def call(self, method, url, json=None, csrf=True):
        headers = {"X-CSRF-Token": self._token()} if csrf and method != "get" else {}
        r = getattr(self.c, method)("/api/v1" + url, json=json, headers=headers)
        data = r.get_json(silent=True)
        if isinstance(data, dict) and data.get("csrfToken"):
            self.csrf = data["csrfToken"]
        return r

    def get(self, url): return self.call("get", url)
    def post(self, url, json=None, **kw): return self.call("post", url, json, **kw)
    def put(self, url, json=None): return self.call("put", url, json)
    def delete(self, url): return self.call("delete", url)


@pytest.fixture()
def api(app):
    return Api(app)


GOOD_PW = "Correct-horse-9"


def register(api, email="owner@example.com", business="Corner Shop", password=GOOD_PW):
    return api.post("/auth/register", {"email": email, "full_name": "Test Owner",
                                       "password": password, "business_name": business})


def add_member(app, owner_email, role_key, email, password=GOOD_PW):
    """Create an employee in the same business as `owner_email` (employee routes come later)."""
    from app.models import BusinessMembership, Role, User
    from app.services import passwords
    from app.services.rbac import sync_roles_and_permissions
    sync_roles_and_permissions()
    owner = User.query.filter_by(email=owner_email).one()
    biz = owner.memberships[0].business_id
    u = User(email=email, full_name=role_key, password_hash=passwords.hash_password(password))
    db.session.add(u)
    db.session.flush()
    db.session.add(BusinessMembership(business_id=biz, user_id=u.id, role_id=Role.query.filter_by(key=role_key).one().id))
    db.session.commit()
    c = Api(app)
    assert c.post("/auth/login", {"email": email, "password": password}).status_code == 200
    return c


@pytest.fixture()
def shop(app, api):
    """Owner of business A with one product, plus owner of business B with one product."""
    register(api, "a@example.com", "Shop A")
    b = Api(app)
    register(b, "b@example.com", "Shop B")
    pa = api.post("/products", PRODUCT).get_json()["data"]
    pb = b.post("/products", {**PRODUCT, "sku": "B-1"}).get_json()["data"]
    return api, b, pa, pb


PRODUCT = {"sku": "COLA-1", "name": "Cola 500ml", "purchase_price": "40.00", "selling_price": "60.00",
           "reorder_level": "5", "opening_stock": "20"}
