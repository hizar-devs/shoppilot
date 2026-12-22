# API

The authoritative reference is generated from the running code: **`GET /api/v1/openapi.json`** (paths, methods, required permission, request schemas).

Conventions: JSON; cookie session plus `X-CSRF-Token` (from `GET /api/v1/auth/csrf`) on every non-GET; money is a decimal **string**;
list endpoints take `page` and `per_page` (max 100) and return `{data, meta:{page,perPage,total,pages}}`; errors are
`{success:false, message, errors?:{field:message}}` with 400/401/403/404/409/422/423/429.
