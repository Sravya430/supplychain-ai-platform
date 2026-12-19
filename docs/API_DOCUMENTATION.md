# Nitisara API Documentation

Base URL (local development): `http://localhost:8081/api`  
All endpoints except `/api/health`, `/api/auth/config`, and `/api/auth/csrf` require an authenticated session cookie. Unsafe methods (`POST`, `PUT`, `DELETE`) require the `X-XSRF-TOKEN` header.

## Error Contract
All errors are normalized by `GlobalExceptionHandler`:
```json
{
  "status": 409,
  "detail": "A record with the same unique identifier already exists."
}
```
Internal stack traces, SQL queries, and raw upstream responses are never returned.

## Public & Auth Endpoints
- `GET /api/health` — Minimal liveness check (`UP`).
- `GET /api/auth/config` — Returns `{"authenticationEnabled": true|false}`.
- `GET /api/auth/csrf` — Returns `{"headerName": "X-XSRF-TOKEN", "token": "..."}`.
- `GET /api/auth/session` *(authenticated)* — Returns signed-in user `{id, displayName, email, roles}`.
- `POST /api/auth/logout` *(CSRF required)* — Invalidates session and initiates OIDC logout.

## Inventory & Stock Accounting
- `GET /api/inventory` — List all inventory items.
- `GET /api/inventory/{id}` — Retrieve single inventory item.
- `POST /api/inventory` *(ADMIN, INVENTORY_MANAGER)* — Create item + `OPENING` movement ledger row.
- `PUT /api/inventory/{id}` *(ADMIN, INVENTORY_MANAGER)* — Update metadata/price/warehouse (rejects direct `quantity` edits).
- `DELETE /api/inventory/{id}` *(ADMIN, INVENTORY_MANAGER)* — Delete item if no movement or PO history exists (`409` otherwise).
- `GET /api/inventory/{id}/stock` — On-hand, allocated, available (`onHand - allocated`), confirmed incoming, inventory position.
- `GET /api/inventory/{id}/movements` — Append-only physical stock movement ledger.
- `POST /api/inventory/{id}/adjustments` *(ADMIN, INVENTORY_MANAGER)* — Reasoned stock adjustment (`newQuantity`, `reason`, optional `reference`).
- `GET /api/inventory/{id}/allocations` — List active and released allocations.
- `POST /api/inventory/{id}/allocations` *(ADMIN, OPERATIONS_MANAGER)* — Row-locked allocation (`allocationReference`, `quantity`).
- `DELETE /api/inventory/{id}/allocations/{reference}` *(ADMIN, OPERATIONS_MANAGER)* — Release active allocation.

## Procurement & Receipts
- `POST /api/inventory/purchase-orders` *(ADMIN, OPERATIONS_MANAGER)* — Create PO (multi-line rows locked in sorted `inventoryId` order).
- `GET /api/inventory/purchase-orders/{id}` — Retrieve PO, lines, and receipts.
- `GET /api/inventory/{id}/purchase-orders` — List POs/lines/receipts for an inventory item.
- `POST /api/inventory/purchase-orders/{id}/receipts` *(ADMIN, OPERATIONS_MANAGER)* — Idempotent partial/full goods receipt (`purchaseOrderLineId`, `receiptReference`, `quantity`, optional `actualReceiptDate`).
- `DELETE /api/inventory/purchase-orders/{orderId}/receipts/{receiptId}` *(ADMIN, OPERATIONS_MANAGER)* — Cancel receipt in place with `{"reason": "..."}`, reversing stock and recording `GOODS_RECEIPT_REVERSAL`.

## Policies & Assessments
- `GET /api/inventory/{id}/policy` — Retrieve active replenishment policy.
- `PUT /api/inventory/{id}/policy` *(ADMIN, INVENTORY_MANAGER)* — Create/update policy for `effectiveDate` (`MOQ > 0`, `packSize > 0`, `max >= target >= safety`).
- `GET /api/inventory/assessments` — Deterministic assessments for all inventory items.
- `GET /api/inventory/{id}/assessment` — Single-item assessment.
- `POST /api/inventory/{id}/assessment/review` *(ADMIN, OPERATIONS_MANAGER)* — Record `ACCEPTED`, `DEFERRED`, or `DISMISSED` against current `assessmentKey`.

## Suppliers, Shipments & Status
- `GET/POST /api/suppliers`, `GET/PUT/DELETE /api/suppliers/{id}` — Mutations: `ADMIN`, `OPERATIONS_MANAGER`. Validates email format, rating `0.00–5.00`, status (`ACTIVE`, `INACTIVE`, `UNDER_REVIEW`), unique `supplierCode`.
- `GET/POST /api/shipments`, `GET/PUT/DELETE /api/shipments/{id}` — Mutations: `ADMIN`, `OPERATIONS_MANAGER`. Statuses: `PENDING`, `IN_TRANSIT`, `DELIVERED`, `DELAYED`. Unique `trackingNumber`.
- `GET /api/status` — Recorded `system_status` rows.
- `GET /api/health/database` — PostgreSQL connectivity check.

## AI & Forecast Proxy (BFF)
- `GET /api/forecast/demand` — Requests `source=actual` only from FastAPI (returns `503` when unavailable; never falls back to simulated data).
- `GET /api/forecast/demo/demand` — Requests `source=simulated` explicitly from FastAPI.
- `GET /api/ai/health` — Proxies FastAPI `/api/health/`.
- `GET /api/ai/database` — Proxies FastAPI `/api/health/database`.
- `GET /api/ai/readiness` — Proxies FastAPI `/api/health/readiness` (includes `modelArtifactSha256`).

## Admin User Management (`ADMIN` only)
- `GET /api/admin/users` — List local OIDC user mappings.
- `POST /api/admin/users` — Create mapping (`subject`, `displayName`, `email`, `roles`).
- `PUT /api/admin/users/{id}/roles` — Replace roles (protects last enabled `ADMIN`).
- `PUT /api/admin/users/{id}/enabled` — Enable/disable account (protects last enabled `ADMIN`).

## FastAPI Internal Endpoints (`127.0.0.1:8001`, no browser CORS)
- `GET /`, `GET /api/health/`, `GET /api/health/database`, `GET /api/health/readiness`
- `GET /api/forecast/demand?source=actual|simulated`
- `GET /api/data/summary`, `/api/data/records`, `/api/data/demand-history`, `/api/data/demand-history/summary`
