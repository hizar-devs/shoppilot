# Security

| Area | What is implemented | Where |
|---|---|---|
| Passwords | Argon2id, transparent re-hash on login, length and composition rules, never logged | `services/passwords.py` |
| Sessions | HttpOnly + SameSite=Lax cookie (Secure in production), rotated on login, 2 h idle / 12 h absolute expiry, deactivated users cut off on the next request | `security.py` |
| CSRF | `X-CSRF-Token` required on every POST/PUT/DELETE | `security.py` |
| Authorization | Deny-by-default guard; permission per route; roles are server-side only | `security.py`, `permissions.py` |
| Tenant isolation | `tenant_query`, composite FKs, 404 for foreign ids, isolation tests on every business route | `tenancy.py`, `tests/` |
| Brute force | Per-account lockout (5 failures, 15 min, stored in the DB) and per-IP rate limits | `routes/auth.py` |
| Enumeration | Same response and similar timing for unknown email vs wrong password; reset request always answers the same | `routes/auth.py` |
| Password reset | Single-use token, 30 min, only its SHA-256 is stored | `routes/auth.py` |
| Input | Pydantic schemas, unknown fields rejected (so `business_id` or `isAdmin` in a body is a 422), decimals bounded | `validation.py` |
| SQL injection | SQLAlchemy parameters everywhere; LIKE wildcards escaped | tests with injection strings |
| XSS | React escapes output; the API sends `Content-Security-Policy: default-src 'none'`, `nosniff`, `X-Frame-Options: DENY` | `security.py` |
| CORS | Only `FRONTEND_ORIGIN`, with credentials | `__init__.py` |
| Secrets | Environment variables only; production refuses to start without `SECRET_KEY`/`DATABASE_URL`; `.env` is git-ignored | `config.py` |
| Audit | Append-only `audit_logs` for sign-ins, lockouts, and every business change | `services/audit.py` |
| Cards | Never stored or processed | no such columns |

## Known limits (honest list)

- **Rate limits are in memory** (per server process). They reset on restart and are not shared across several backend copies. Account lockout is stored in the database and is not affected. Use a shared store (Redis) or a gateway limit before running multiple instances.
- **Email is not sent** until SMTP is implemented behind `services/mailer.py`; reset codes only reach the log. Employees get a temporary password from the owner.
- **No two-factor authentication**, no password-breach check.
- **PostgreSQL Row-Level Security is not enabled.** Isolation relies on the application layer plus composite foreign keys.
- **Product image upload is not implemented** (only a path column exists).
- The backend tests, migrations and browser tests run on PostgreSQL 17 in CI. The Docker images and `docker-compose.yml` have **not** been built or run anywhere yet (Docker is not installed on the development PC).
