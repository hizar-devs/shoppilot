from flask import jsonify
from pydantic import ValidationError
from werkzeug.exceptions import HTTPException

from app.extensions import db


class ApiError(Exception):
    def __init__(self, message: str, status: int = 400, fields: dict | None = None):
        self.message, self.status, self.fields = message, status, fields


def error_response(message: str, status: int, fields: dict | None = None):
    body = {"success": False, "message": message}
    if fields:
        body["errors"] = fields
    return jsonify(body), status


def register_error_handlers(app):
    @app.errorhandler(ApiError)
    def _api(e):
        db.session.rollback()  # an error must never leave half-finished work behind
        return error_response(e.message, e.status, e.fields)

    @app.errorhandler(ValidationError)
    def _validation(e):
        db.session.rollback()
        fields = {".".join(str(p) for p in err["loc"]) or "body": err["msg"] for err in e.errors()}
        return error_response("Please correct the highlighted fields.", 422, fields)

    @app.errorhandler(HTTPException)
    def _http(e):
        return error_response(e.description or e.name, e.code or 500)

    @app.errorhandler(Exception)
    def _unexpected(e):
        db.session.rollback()
        app.logger.exception("Unhandled error")
        return error_response("Something went wrong on our side.", 500)
