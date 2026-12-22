# Testing

| Layer | Tool | Count | Run |
|---|---|---|---|
| Backend unit + integration + authorization + isolation + DB constraints | pytest | 81 | `cd backend && python -m pytest -q` |
| Frontend unit + component | Vitest + Testing Library | 10 | `cd frontend && npm test` |
| End to end (real Flask + real DB + real browser) | Playwright | 3 | `npm run build && npm start`, then `npx playwright test` |

Backend tests use in-memory SQLite by default. Set `TEST_DATABASE_URL` to a PostgreSQL database **with "test" in its name** to run them on PostgreSQL
(they wipe that database). CI runs the backend suite on PostgreSQL 17 and also checks the migrations go up, down and up again.

What is covered: registration, login, lockout, rate limiting, CSRF, password reset, session expiry; product creation, search and pagination;
inventory adjustments, the stock ledger, negative-stock rule, low-stock alerts; sales (tax rounding, change, credit sales, discounts needing permission);
partial and full refunds; purchases and supplier payments; financial reports against hand-computed numbers; employees and role limits;
notifications; platform admin; OpenAPI completeness; **every business route attacked from a second business**.

Not covered: concurrency under real parallel load (row locks are only effective on PostgreSQL), accessibility audits with tooling, email delivery.
