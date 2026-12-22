from flask import Blueprint

api_v1 = Blueprint("api_v1", __name__, url_prefix="/api/v1")


def register_blueprints(app):
    from app.routes import auth, business, catalog, health, inventory, parties, people, purchases, expenses, reports, sales  # noqa: F401
    from app import docs  # noqa: F401

    app.register_blueprint(api_v1)
