# ShopPilot

Business and inventory management for small shops, supermarkets and distributors: products, stock, point of sale, purchases,
customers, suppliers, employees, expenses and financial reports. **Multi-tenant**: many independent businesses share one installation,
and one business can never see another's data.

**Stack:** Next.js (App Router, TypeScript strict, Tailwind) · Flask + SQLAlchemy + Alembic · PostgreSQL · Docker · GitHub Actions

**Live demo:** https://hizar-devs.github.io/shoppilot/ (sample data in your browser; see *About the live demo*)

| Dashboard | Point of sale |
|---|---|
| ![Dashboard](docs/screenshots/dashboard.png) | ![POS](docs/screenshots/pos.png) |
| **Products** | **Reports** |
| ![Products](docs/screenshots/products.png) | ![Reports](docs/screenshots/reports.png) |

## Features
- **Sign-in and roles:** Argon2id passwords, lockout, password reset, sessions with expiry. Roles: Platform Super Admin, Business Owner, Business Manager, Cashier, Inventory Manager. All permissions are enforced by the server.
- **Catalogue and stock:** products, categories, SKU and barcode, archive/restore, search and filters, stock adjustments, a full movement ledger, low-stock alerts, inventory valuation, no negative stock unless a business allows it.
- **POS:** barcode input, cart, per-line discounts (permission-controlled), tax, cash/card/bank payments (recorded), change, credit sales for customers, printable receipts, refunds with authorisation that restock items.
- **Purchasing:** purchase orders, receive stock (updates cost price), supplier payments and balances.
- **Money:** exact decimal maths; reports separate revenue, gross profit, net profit, expenses and tax.
- **Team:** employees, role changes, deactivation, activity and audit log, notifications and announcements.
- **API docs:** OpenAPI generated from the code at `/api/v1/openapi.json`.

## About the live demo
GitHub Pages can only host static files, so the live demo runs a **browser-only copy of the API** with sample data (a fictional shop). Nothing is sent to a
server, nothing you enter is stored anywhere except your own browser, and no database is hosted for it. Sign in with the role buttons (password `demo-password-2026`).
The real application is the Flask + PostgreSQL stack in this repository.

## Honest limits
No payment processor (card/bank payments are recorded by staff, never processed). Email is not sent until SMTP is configured. Rate limits are
per-process. No two-factor authentication, no image upload, no stock transfers between locations, no PostgreSQL Row-Level Security.
Full list: [docs/SECURITY.md](docs/SECURITY.md).

## Quick start (development)
```
# 1. database: create a PostgreSQL database and user, or use SQLite for a first look
cd backend
py -3.14 -m venv .venv && .venv\Scripts\python -m pip install -r requirements.txt
copy .env.example .env                  # fill in real values; never commit .env
.venv\Scripts\python -m flask db upgrade
.venv\Scripts\python -m flask run --port 5000

# 2. frontend (new terminal)
cd frontend && npm install
set BACKEND_URL=http://127.0.0.1:5000 && npm run dev      # open http://localhost:3000 and register
```
Run everything in containers: [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md).

## Documentation
[Architecture](docs/ARCHITECTURE.md) · [Database schema](docs/DATABASE.md) · [API](docs/API.md) · [Security](docs/SECURITY.md) · [Testing](docs/TESTING.md) · [Deployment and backups](docs/DEPLOYMENT.md) · [Troubleshooting](docs/TROUBLESHOOTING.md)
