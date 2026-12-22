"""Pluggable email. Without SMTP configured, messages go to the log only (nothing is sent)."""

import logging

logger = logging.getLogger("shoppilot.mail")
outbox: list[dict] = []  # inspected by tests


def send_email(to: str, subject: str, body: str) -> None:
    outbox.append({"to": to, "subject": subject, "body": body})
    logger.info("Email NOT sent (SMTP not configured): to=%s subject=%s", to, subject)
