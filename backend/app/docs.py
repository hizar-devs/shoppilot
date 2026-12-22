"""OpenAPI generated from the real routes, permissions and validation schemas."""

from flask import current_app

from app.routes import api_v1
from app.security import public


def accepts(model):
    """Mark which Pydantic schema a route validates its JSON body against (used for the docs)."""

    def deco(fn):
        fn._schema = model
        return fn

    return deco


def build_spec(app) -> dict:
    paths: dict = {}
    for rule in sorted(app.url_map.iter_rules(), key=lambda r: r.rule):
        if not rule.rule.startswith("/api/"):
            continue
        view = app.view_functions[rule.endpoint]
        kind, perm = getattr(view, "_access", ("undeclared", None))
        path = rule.rule.replace("<int:", "{").replace("<", "{").replace(">", "}")
        path = path.replace("{", "{", 1)
        for method in sorted(rule.methods - {"HEAD", "OPTIONS"}):
            op = {"operationId": f"{rule.endpoint}_{method.lower()}", "summary": (view.__doc__ or view.__name__.replace("_", " ")).strip().split("\n")[0],
                  "x-access": {"public": "no sign-in", "login": "any signed-in user", "platform": "platform super admin",
                               "permission": f"permission: {perm}"}.get(kind, kind),
                  "responses": {"200": {"description": "Success"}, "401": {"description": "Not signed in"},
                                "403": {"description": "Forbidden"}, "422": {"description": "Validation error"}}}
            if kind != "public":
                op["security"] = [{"sessionCookie": []}]
            schema = getattr(view, "_schema", None)
            if schema is not None and method in ("POST", "PUT", "PATCH"):
                op["requestBody"] = {"required": True, "content": {"application/json": {"schema": schema.model_json_schema()}}}
            paths.setdefault(path, {})[method.lower()] = op
    return {"openapi": "3.0.3",
            "info": {"title": "ShopPilot API", "version": "1.0.0",
                     "description": "Cookie session + `X-CSRF-Token` header on every state-changing request (get one from GET /auth/csrf). "
                                    "Money is always a decimal string. Every permission is enforced on the server."},
            "servers": [{"url": "/"}],
            "components": {"securitySchemes": {"sessionCookie": {"type": "apiKey", "in": "cookie", "name": "shoppilot_session"}}},
            "paths": paths}


@api_v1.get("/openapi.json")
@public
def openapi():
    return build_spec(current_app)
