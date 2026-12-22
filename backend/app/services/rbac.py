from app.extensions import db
from app.models import Permission, Role
from app.permissions import PERMISSIONS, ROLE_NAMES, ROLE_PERMISSIONS


def sync_roles_and_permissions() -> None:
    """Idempotently make the database match app/permissions.py."""
    perms = {p.key: p for p in Permission.query.all()}
    for key, desc in PERMISSIONS.items():
        if key not in perms:
            perms[key] = Permission(key=key, description=desc)
            db.session.add(perms[key])
        else:
            perms[key].description = desc
    roles = {r.key: r for r in Role.query.all()}
    for key, granted in ROLE_PERMISSIONS.items():
        role = roles.get(key) or Role(key=key, name=ROLE_NAMES[key])
        role.name = ROLE_NAMES[key]
        role.permissions = [perms[k] for k in sorted(granted)]
        db.session.add(role)
    db.session.commit()
