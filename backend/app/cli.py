import getpass

import click
from flask import Flask

from app.extensions import db
from app.models import User
from app.services import passwords
from app.services.rbac import sync_roles_and_permissions


def register_cli(app: Flask) -> None:
    @app.cli.command("sync-roles")
    def sync_roles():
        """Create/refresh the roles and permissions in the database."""
        sync_roles_and_permissions()
        click.echo("Roles and permissions are up to date.")

    @app.cli.command("create-platform-admin")
    @click.option("--email", prompt=True)
    @click.option("--name", prompt="Full name")
    def create_platform_admin(email, name):
        """Create a Platform Super Admin (outside any business). The password is asked for, never stored in shell history."""
        password = getpass.getpass("Password: ")
        problem = passwords.password_problem(password, email)
        if problem:
            raise click.ClickException(problem)
        if User.query.filter_by(email=email.lower()).first():
            raise click.ClickException("That email already exists.")
        db.session.add(User(email=email.lower(), full_name=name, is_platform_admin=True,
                            password_hash=passwords.hash_password(password)))
        db.session.commit()
        click.echo("Platform admin created.")
