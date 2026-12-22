# Architecture

```
Browser ──HTTPS──> Next.js (App Router, TypeScript, Tailwind)
                      │   same-origin proxy: /api/* -> Flask      (session cookie stays first-party, HttpOnly)
                      ▼
                   Flask API  (application factory, blueprints, Pydantic validation)
                      │   SQLAlchemy 2 + Alembic migrations
                      ▼
                   PostgreSQL (only the API can reach it)
```

## Decisions and why

| Decision | Reason |
|---|---|
| One database, `business_id` on every tenant table | Simple to run and migrate; isolation is enforced three ways: the `tenant_query` helper, composite foreign keys, and tests that attack every route from a second business. |
| Composite FKs `(business_id, id)` | A bug in route code still cannot attach business A's sale to business B's product: the database refuses. |
| Deny-by-default guard | Every route must declare `@public`, `@login_required`, `@requires("permission")` or `@platform_admin_only`. An undeclared route returns 403, and a test fails if one exists. |
| Permissions in code, mirrored to the DB | `app/permissions.py` is the single reviewed list of who can do what; `flask sync-roles` makes the DB match. |
| Other business's id looks like "not found" (404) | Does not confirm that a record exists elsewhere. |
| Money = `Numeric` + `Decimal`; strings in JSON | No floating point anywhere. The browser previews totals with BigInt cents, and the server is the source of truth. |
| One stock service | `apply_movement` locks the inventory row, writes an immutable `stock_movements` row and updates the quantity in the caller's transaction. Stock cannot drift from its ledger. |
| Sale/purchase/refund = one transaction | Any error rolls everything back (the error handler also rolls back). |
| Receipt/PO numbers allocated under a row lock | Concurrent sales cannot collide. |
| Archive, never hard-delete products/customers | History (sales, ledger) must stay intact. |
| Payments are *recorded* | There is no payment processor; card and bank amounts are entered by staff. Card numbers are never stored. |

## Backend layout

```
app/__init__.py      factory            app/security.py   guard, CSRF, sessions, rate limits, headers
app/models/          tables             app/permissions.py  roles x permissions
app/routes/          HTTP endpoints     app/tenancy.py     tenant_query / tenant_get / paginate
app/services/        stock, reports, audit, passwords, mail, notifications
app/docs.py          OpenAPI generated from the real routes and schemas (GET /api/v1/openapi.json)
```

## Frontend layout

`src/app/(auth)` sign-in, register, reset. `src/app/(app)` the signed-in application (shell, one folder per screen).
`src/components/ui` design kit (buttons, modal, table, toasts, states). `src/lib` API client, auth context, exact-money helpers.
