"""ShopPilot API: application factory."""

from flask import Flask
from flask_cors import CORS

from app import security
from app.config import get_config
from app.errors import register_error_handlers
from app.extensions import db, migrate
from app.logging_config import init_logging
from app.routes import register_blueprints


def create_app(config_name: str | None = None) -> Flask:
    app = Flask(__name__)
    app.config.from_object(get_config(config_name))
    if app.config["APP_ENV"] == "testing":
        app.config["RATELIMIT_DISABLED"] = False
    db.init_app(app)
    from app import models  # noqa: F401  (register every table for migrations)

    migrate.init_app(app, db, compare_type=True)
    # Only the configured frontend origin may call the API from a browser, with cookies.
    CORS(app, resources={r"/api/*": {"origins": [app.config["FRONTEND_ORIGIN"]]}}, supports_credentials=True,
         allow_headers=["Content-Type", "X-CSRF-Token"])
    init_logging(app)
    security.init_security(app)
    register_error_handlers(app)
    register_blueprints(app)
    from app.cli import register_cli

    register_cli(app)
    return app
