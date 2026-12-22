"""Configuration, selected by APP_ENV. Secrets come from environment variables only."""

import os


def _env(name: str) -> str | None:
    value = os.environ.get(name, "").strip()
    return value or None


def normalize_database_url(url: str | None) -> str | None:
    """Use the installed psycopg (v3) driver for PostgreSQL URLs."""
    if not url:
        return None
    for prefix in ("postgres://", "postgresql://"):
        if url.startswith(prefix):
            return "postgresql+psycopg://" + url[len(prefix):]
    return url


class BaseConfig:
    APP_ENV = "base"
    SQLALCHEMY_TRACK_MODIFICATIONS = False
    JSON_SORT_KEYS = False
    FRONTEND_ORIGIN = _env("FRONTEND_ORIGIN") or "http://localhost:3000"
    SECRET_KEY = _env("SECRET_KEY")


class DevelopmentConfig(BaseConfig):
    APP_ENV = "development"
    SQLALCHEMY_DATABASE_URI = normalize_database_url(_env("DATABASE_URL"))
    SECRET_KEY = BaseConfig.SECRET_KEY or "dev-only-not-a-secret"
    SESSION_COOKIE_SECURE = False


class TestingConfig(BaseConfig):
    """Tests wipe their database: a PostgreSQL URL must contain 'test' in its name."""

    APP_ENV = "testing"
    TESTING = True
    SECRET_KEY = "testing-only"

    @staticmethod
    def database_url() -> str:
        url = normalize_database_url(_env("TEST_DATABASE_URL")) or "sqlite://"
        if url.startswith("postgresql"):
            name = url.rsplit("/", 1)[-1].split("?", 1)[0]
            if "test" not in name.lower():
                raise RuntimeError("TEST_DATABASE_URL must point to a database with 'test' in its name.")
            if url == normalize_database_url(_env("DATABASE_URL")):
                raise RuntimeError("TEST_DATABASE_URL must differ from DATABASE_URL.")
        return url


class ProductionConfig(BaseConfig):
    APP_ENV = "production"
    SQLALCHEMY_DATABASE_URI = normalize_database_url(_env("DATABASE_URL"))
    SESSION_COOKIE_SECURE = True

    def __init__(self) -> None:  # fail fast on missing secrets
        if not self.SECRET_KEY or not self.SQLALCHEMY_DATABASE_URI:
            raise RuntimeError("SECRET_KEY and DATABASE_URL must be set in production.")


def get_config(name: str | None = None):
    name = (name or _env("APP_ENV") or "development").lower()
    if name == "testing":
        cfg = TestingConfig()
        cfg.SQLALCHEMY_DATABASE_URI = TestingConfig.database_url()
        return cfg
    if name == "production":
        return ProductionConfig()
    return DevelopmentConfig()
