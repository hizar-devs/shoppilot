from app.models import Permission, Role
from app.services.rbac import sync_roles_and_permissions


def test_openapi_documents_every_route(app, api):
    spec = api.get("/openapi.json").get_json()
    documented = {(p, m) for p, ops in spec["paths"].items() for m in ops}
    real = {(r.rule.replace("<int:", "{").replace("<", "{").replace(">", "}"), m.lower()) for r in app.url_map.iter_rules()
            if r.rule.startswith("/api/") for m in r.methods - {"HEAD", "OPTIONS"}}
    assert real == documented
    assert "requestBody" in spec["paths"]["/api/v1/products"]["post"]
    assert spec["paths"]["/api/v1/sales/{sale_id}/refund"]["post"]["x-access"] == "permission: sale.refund"


def test_role_sync_is_idempotent_and_matches_matrix(app):
    sync_roles_and_permissions(); sync_roles_and_permissions()
    cashier = Role.query.filter_by(key="cashier").one()
    keys = {p.key for p in cashier.permissions}
    assert "sale.create" in keys and "sale.refund" not in keys and "employee.write" not in keys
    assert Permission.query.count() == len({p.key for r in Role.query.all() for p in r.permissions} | {"business.settings"})


def test_health_check(api):
    assert api.get("/health").get_json()["status"] == "ok"


def test_production_refuses_to_start_without_secrets(monkeypatch):
    import pytest
    from app import create_app
    monkeypatch.delenv("SECRET_KEY", raising=False)
    monkeypatch.delenv("DATABASE_URL", raising=False)
    with pytest.raises(RuntimeError):
        create_app("production")
