# Deployment

## Docker Compose (single server)
```
cp .env.example .env          # set POSTGRES_PASSWORD and SECRET_KEY to long random values
docker compose up --build -d
docker compose exec backend flask create-platform-admin     # optional super admin
```
The database and API are **not** published; only the web app on port 3000 is. Put it behind HTTPS (Caddy, nginx, a cloud load balancer);
`Secure` cookies and HSTS are enabled in production, so plain HTTP will not keep a session.
`PUBLIC_URL` must be the exact public address (it is the CORS origin).

Migrations run automatically on backend start (`flask db upgrade`).

## Backups (PostgreSQL)
```
docker compose exec db pg_dump -U shoppilot -Fc shoppilot > shoppilot-$(date +%F).dump        # backup
docker compose exec -T db pg_restore -U shoppilot -d shoppilot --clean < shoppilot-DATE.dump   # restore
```
Schedule the dump (cron / systemd timer), keep copies off the server, and **test a restore** before you rely on it.

## Health checks
`GET /api/v1/health` (checks the database). Both containers define Docker health checks. Logs are JSON on stdout with a request id.
