# Database schema

Generated from the models by `backend/scripts_gen_schema_doc.py`. PostgreSQL in production.

Every table that holds business data has a NOT NULL, indexed `business_id`. Child tables reference parents through
composite foreign keys `(business_id, id)`, so the database refuses cross-business references.

## `audit_logs`

| Column | Type | Null | Notes |
|---|---|---|---|
| id | INTEGER | no | PK |
| business_id | INTEGER | yes | indexed; FK businesses.id |
| actor_user_id | INTEGER | yes | FK users.id |
| action | VARCHAR(80) | no |  |
| entity_type | VARCHAR(60) | yes |  |
| entity_id | VARCHAR(40) | yes |  |
| detail | JSON | yes |  |
| ip_address | VARCHAR(45) | yes |  |
| created_at | DATETIME | no | indexed |

## `business_memberships`

| Column | Type | Null | Notes |
|---|---|---|---|
| id | INTEGER | no | PK |
| business_id | INTEGER | no | FK businesses.id |
| user_id | INTEGER | no | indexed; FK users.id |
| role_id | INTEGER | no | FK roles.id |
| is_active | BOOLEAN | no |  |
| created_at | DATETIME | no |  |
| updated_at | DATETIME | no |  |

Constraints:

- unique `business_id, user_id`

## `businesses`

| Column | Type | Null | Notes |
|---|---|---|---|
| id | INTEGER | no | PK |
| name | VARCHAR(120) | no |  |
| slug | VARCHAR(60) | no | unique |
| currency | VARCHAR(3) | no |  |
| default_tax_rate | NUMERIC(5, 2) | no |  |
| allow_negative_stock | BOOLEAN | no |  |
| is_active | BOOLEAN | no |  |
| created_at | DATETIME | no |  |
| updated_at | DATETIME | no |  |

Constraints:

- unique `slug`
- check `default_tax_rate >= 0 AND default_tax_rate <= 100`

## `categories`

| Column | Type | Null | Notes |
|---|---|---|---|
| id | INTEGER | no | PK |
| name | VARCHAR(80) | no |  |
| business_id | INTEGER | no | indexed; FK businesses.id |
| created_at | DATETIME | no |  |
| updated_at | DATETIME | no |  |

Constraints:

- unique `business_id, id`
- unique `business_id, name`

## `customers`

| Column | Type | Null | Notes |
|---|---|---|---|
| id | INTEGER | no | PK |
| name | VARCHAR(120) | no | indexed |
| phone | VARCHAR(30) | yes |  |
| email | VARCHAR(254) | yes |  |
| address | VARCHAR(255) | yes |  |
| is_active | BOOLEAN | no |  |
| business_id | INTEGER | no | indexed; FK businesses.id |
| created_at | DATETIME | no |  |
| updated_at | DATETIME | no |  |

Constraints:

- unique `business_id, id`

## `expenses`

| Column | Type | Null | Notes |
|---|---|---|---|
| id | INTEGER | no | PK |
| category | VARCHAR(60) | no |  |
| description | TEXT | yes |  |
| amount | NUMERIC(14, 2) | no |  |
| expense_date | DATE | no |  |
| created_by | INTEGER | no | FK users.id |
| business_id | INTEGER | no | indexed; FK businesses.id |
| created_at | DATETIME | no |  |
| updated_at | DATETIME | no |  |

Constraints:

- check `amount > 0`

## `inventory`

| Column | Type | Null | Notes |
|---|---|---|---|
| id | INTEGER | no | PK |
| product_id | INTEGER | no | unique; FK products.id |
| quantity | NUMERIC(14, 3) | no |  |
| updated_at | DATETIME | no |  |
| business_id | INTEGER | no | indexed; FK products.business_id, businesses.id |

Constraints:

- unique `product_id`
- composite FK `business_id, product_id` -> `products`(business_id, id)

## `notifications`

| Column | Type | Null | Notes |
|---|---|---|---|
| id | INTEGER | no | PK |
| user_id | INTEGER | no | indexed; FK users.id |
| kind | VARCHAR(20) | no |  |
| title | VARCHAR(160) | no |  |
| body | VARCHAR(500) | yes |  |
| is_read | BOOLEAN | no |  |
| created_at | DATETIME | no |  |
| business_id | INTEGER | no | indexed; FK businesses.id |

Constraints:

- check `kind IN ('low_stock', 'sale', 'purchase', 'announcement', 'system')`

## `password_reset_tokens`

| Column | Type | Null | Notes |
|---|---|---|---|
| id | INTEGER | no | PK |
| user_id | INTEGER | no | indexed; FK users.id |
| token_hash | VARCHAR(64) | no | unique |
| expires_at | DATETIME | no |  |
| used_at | DATETIME | yes |  |
| created_at | DATETIME | no |  |

Constraints:

- unique `token_hash`

## `payments`

| Column | Type | Null | Notes |
|---|---|---|---|
| id | INTEGER | no | PK |
| direction | VARCHAR(3) | no |  |
| method | VARCHAR(20) | no |  |
| amount | NUMERIC(14, 2) | no |  |
| sale_id | INTEGER | yes | indexed; FK sales.id |
| purchase_id | INTEGER | yes | indexed; FK purchases.id |
| reference | VARCHAR(80) | yes |  |
| created_by | INTEGER | no | FK users.id |
| created_at | DATETIME | no | indexed |
| business_id | INTEGER | no | indexed; FK sales.business_id, purchases.business_id, businesses.id |

Constraints:

- check `direction IN ('in', 'out')`
- check `method IN ('cash', 'card_manual', 'bank_transfer', 'other')`
- check `NOT (sale_id IS NOT NULL AND purchase_id IS NOT NULL)`
- check `amount > 0`
- composite FK `business_id, purchase_id` -> `purchases`(business_id, id)
- composite FK `business_id, sale_id` -> `sales`(business_id, id)

## `permissions`

| Column | Type | Null | Notes |
|---|---|---|---|
| id | INTEGER | no | PK |
| key | VARCHAR(60) | no | unique |
| description | VARCHAR(200) | no |  |

Constraints:

- unique `key`

## `products`

| Column | Type | Null | Notes |
|---|---|---|---|
| id | INTEGER | no | PK |
| category_id | INTEGER | yes | FK categories.id |
| sku | VARCHAR(64) | no |  |
| barcode | VARCHAR(64) | yes |  |
| name | VARCHAR(160) | no | indexed |
| description | TEXT | yes |  |
| image_path | VARCHAR(255) | yes |  |
| purchase_price | NUMERIC(14, 2) | no |  |
| selling_price | NUMERIC(14, 2) | no |  |
| tax_rate | NUMERIC(5, 2) | yes |  |
| reorder_level | NUMERIC(14, 3) | no |  |
| is_archived | BOOLEAN | no |  |
| business_id | INTEGER | no | indexed; FK categories.business_id, businesses.id |
| created_at | DATETIME | no |  |
| updated_at | DATETIME | no |  |

Constraints:

- check `purchase_price >= 0 AND selling_price >= 0`
- check `reorder_level >= 0`
- composite FK `business_id, category_id` -> `categories`(business_id, id)
- unique `business_id, barcode`
- unique `business_id, id`
- unique `business_id, sku`

## `purchase_items`

| Column | Type | Null | Notes |
|---|---|---|---|
| id | INTEGER | no | PK |
| purchase_id | INTEGER | no | indexed; FK purchases.id |
| product_id | INTEGER | no | FK products.id |
| quantity | NUMERIC(14, 3) | no |  |
| unit_cost | NUMERIC(14, 2) | no |  |
| line_total | NUMERIC(14, 2) | no |  |
| business_id | INTEGER | no | indexed; FK businesses.id, purchases.business_id, products.business_id |

Constraints:

- check `quantity > 0 AND unit_cost >= 0 AND line_total >= 0`
- composite FK `business_id, product_id` -> `products`(business_id, id)
- composite FK `business_id, purchase_id` -> `purchases`(business_id, id)

## `purchases`

| Column | Type | Null | Notes |
|---|---|---|---|
| id | INTEGER | no | PK |
| number | VARCHAR(30) | no |  |
| supplier_id | INTEGER | no | FK suppliers.id |
| status | VARCHAR(20) | no |  |
| invoice_ref | VARCHAR(60) | yes |  |
| total | NUMERIC(14, 2) | no |  |
| amount_paid | NUMERIC(14, 2) | no |  |
| created_by | INTEGER | no | FK users.id |
| created_at | DATETIME | no | indexed |
| received_at | DATETIME | yes |  |
| business_id | INTEGER | no | indexed; FK suppliers.business_id, businesses.id |

Constraints:

- check `total >= 0 AND amount_paid >= 0`
- check `status IN ('draft', 'ordered', 'received', 'cancelled')`
- composite FK `business_id, supplier_id` -> `suppliers`(business_id, id)
- unique `business_id, id`
- unique `business_id, number`

## `role_permissions`

| Column | Type | Null | Notes |
|---|---|---|---|
| role_id | INTEGER | no | PK; FK roles.id |
| permission_id | INTEGER | no | PK; FK permissions.id |

## `roles`

| Column | Type | Null | Notes |
|---|---|---|---|
| id | INTEGER | no | PK |
| key | VARCHAR(30) | no | unique |
| name | VARCHAR(60) | no |  |

Constraints:

- unique `key`
- check `key IN ('owner', 'manager', 'cashier', 'inventory_manager')`

## `sale_items`

| Column | Type | Null | Notes |
|---|---|---|---|
| id | INTEGER | no | PK |
| sale_id | INTEGER | no | indexed; FK sales.id |
| product_id | INTEGER | no | FK products.id |
| product_name | VARCHAR(160) | no |  |
| quantity | NUMERIC(14, 3) | no |  |
| unit_price | NUMERIC(14, 2) | no |  |
| unit_cost | NUMERIC(14, 2) | no |  |
| discount | NUMERIC(14, 2) | no |  |
| tax | NUMERIC(14, 2) | no |  |
| line_total | NUMERIC(14, 2) | no |  |
| returned_quantity | NUMERIC(14, 3) | no |  |
| business_id | INTEGER | no | indexed; FK sales.business_id, businesses.id, products.business_id |

Constraints:

- check `unit_price >= 0 AND unit_cost >= 0 AND discount >= 0 AND tax >= 0`
- check `quantity > 0`
- check `returned_quantity >= 0 AND returned_quantity <= quantity`
- composite FK `business_id, product_id` -> `products`(business_id, id)
- composite FK `business_id, sale_id` -> `sales`(business_id, id)

## `sales`

| Column | Type | Null | Notes |
|---|---|---|---|
| id | INTEGER | no | PK |
| receipt_no | VARCHAR(30) | no |  |
| customer_id | INTEGER | yes | FK customers.id |
| cashier_id | INTEGER | no | FK users.id |
| status | VARCHAR(20) | no |  |
| subtotal | NUMERIC(14, 2) | no |  |
| discount_total | NUMERIC(14, 2) | no |  |
| tax_total | NUMERIC(14, 2) | no |  |
| total | NUMERIC(14, 2) | no |  |
| amount_paid | NUMERIC(14, 2) | no |  |
| refunded_total | NUMERIC(14, 2) | no |  |
| note | VARCHAR(255) | yes |  |
| created_at | DATETIME | no | indexed |
| business_id | INTEGER | no | indexed; FK businesses.id, customers.business_id |

Constraints:

- check `subtotal >= 0 AND discount_total >= 0 AND tax_total >= 0 AND amount_paid >= 0`
- check `refunded_total >= 0 AND refunded_total <= total`
- check `status IN ('completed', 'partially_refunded', 'refunded', 'void')`
- check `total = subtotal - discount_total + tax_total`
- composite FK `business_id, customer_id` -> `customers`(business_id, id)
- unique `business_id, id`
- unique `business_id, receipt_no`

## `stock_movements`

| Column | Type | Null | Notes |
|---|---|---|---|
| id | INTEGER | no | PK |
| product_id | INTEGER | no | FK products.id |
| movement_type | VARCHAR(20) | no |  |
| quantity_change | NUMERIC(14, 3) | no |  |
| quantity_after | NUMERIC(14, 3) | no |  |
| unit_cost | NUMERIC(14, 2) | yes |  |
| reference_type | VARCHAR(30) | yes |  |
| reference_id | INTEGER | yes |  |
| note | VARCHAR(255) | yes |  |
| created_by | INTEGER | yes | FK users.id |
| created_at | DATETIME | no |  |
| business_id | INTEGER | no | indexed; FK businesses.id, products.business_id |

Constraints:

- check `quantity_change <> 0`
- check `movement_type IN ('purchase', 'sale', 'return', 'adjustment', 'opening')`
- composite FK `business_id, product_id` -> `products`(business_id, id)

## `suppliers`

| Column | Type | Null | Notes |
|---|---|---|---|
| id | INTEGER | no | PK |
| name | VARCHAR(120) | no | indexed |
| contact_person | VARCHAR(120) | yes |  |
| phone | VARCHAR(30) | yes |  |
| email | VARCHAR(254) | yes |  |
| address | VARCHAR(255) | yes |  |
| is_active | BOOLEAN | no |  |
| business_id | INTEGER | no | indexed; FK businesses.id |
| created_at | DATETIME | no |  |
| updated_at | DATETIME | no |  |

Constraints:

- unique `business_id, id`

## `users`

| Column | Type | Null | Notes |
|---|---|---|---|
| id | INTEGER | no | PK |
| email | VARCHAR(254) | no | unique |
| full_name | VARCHAR(120) | no |  |
| password_hash | VARCHAR(255) | no |  |
| is_active | BOOLEAN | no |  |
| is_platform_admin | BOOLEAN | no |  |
| failed_logins | INTEGER | no |  |
| locked_until | DATETIME | yes |  |
| last_login_at | DATETIME | yes |  |
| created_at | DATETIME | no |  |
| updated_at | DATETIME | no |  |

Constraints:

- unique `email`
- check `email = lower(email)`
