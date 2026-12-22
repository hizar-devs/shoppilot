# Troubleshooting

| Symptom | Cause / fix |
|---|---|
| "Cannot reach the server" in the browser | The Flask API is not running or `BACKEND_URL` (frontend build/start) is wrong. |
| Signed in but immediately signed out in production | The site is served over plain HTTP; `Secure` cookies need HTTPS. |
| 403 "Missing or invalid CSRF token" | Cookies blocked, or the session expired. Reload and sign in again. |
| 423 on login | Account locked for 15 minutes after 5 wrong passwords. |
| 409 "Not enough stock" | The product is below the sale quantity and "Allow selling below zero stock" is off (Settings). |
| Backend refuses to start in production | `SECRET_KEY` or `DATABASE_URL` is missing. |
| Tests say TEST_DATABASE_URL must contain "test" | Safety check: tests wipe that database. |
| `flask db upgrade` fails on a non-empty DB | Never edit applied migrations; add a new one with `flask db migrate`. |
