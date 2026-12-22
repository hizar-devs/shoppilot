from sqlalchemy import text

from app.extensions import db
from app.routes import api_v1
from app.security import public


@api_v1.get("/health")
@public
def health():
    db.session.execute(text("SELECT 1"))
    return {"success": True, "status": "ok"}
