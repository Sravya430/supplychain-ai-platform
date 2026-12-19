# Spring Boot API

The Spring Boot service exposes inventory, shipment, supplier, and system
endpoints on port `8081`. The current controllers query PostgreSQL directly;
the API is not available in the no-database demo setup.

The API uses PostgreSQL through Spring JDBC and a bounded Hikari connection
pool. Flyway applies versioned migrations on startup. Configure `DB_URL`,
`DB_USERNAME`, and `DB_PASSWORD` in the process environment; defaults are
`localhost:5432/nitisara_db` and `nitisara_user`. The password has no source
code default. See the root README for Windows setup and PowerShell commands.

## Authentication and authorization

The API uses Spring Security OAuth2 Client as a BFF. Set `OIDC_ENABLED=true`,
`OIDC_ISSUER_URI`, `OIDC_CLIENT_ID`, and `OIDC_CLIENT_SECRET` in the backend
process environment. Local provider and client setup is documented in
[`dev/keycloak/README.md`](../dev/keycloak/README.md). Local HTTP development
uses `SESSION_COOKIE_SECURE=false`; production must use HTTPS and
`SESSION_COOKIE_SECURE=true`. OIDC is required in every runtime profile except
the single `test` profile; only a single explicit `local` profile permits insecure
cookies. Any other profile combination, including an unrecognized deployment
profile, must use Secure cookies. For local HTTP development, start the backend with
`SPRING_PROFILES_ACTIVE=local` and a configured OIDC provider.
The browser receives an opaque server-side session cookie and an XSRF token;
it does not receive provider bearer tokens. The frontend must include
credentials and `X-XSRF-TOKEN` for mutations.

All `/api/**` routes are denied by default. Health liveness and CSRF/config
bootstrap are public; operational data and forecast routes require a local
application mapping keyed by OIDC issuer and subject. ADMIN manages mappings
at `/api/admin/users/**`. No user is created or granted ADMIN automatically.
An operator can map the first verified identity with
`src/main/resources/db/bootstrap-admin.sql`. Role changes and disablement are
rechecked from PostgreSQL on each request.

The complete route-role matrix and decisions are in
[`../docs/secondary-audit/phase-J-architecture-decisions.md`](../docs/secondary-audit/phase-J-architecture-decisions.md).

Build and run the test suite with:

```bash
.\mvnw.cmd test
```

Backend tests use an isolated in-memory H2 database by default. To run the same
suite against an empty disposable PostgreSQL database, set `TEST_DB_URL`,
`TEST_DB_USERNAME`, `TEST_DB_PASSWORD`, `TEST_DB_DRIVER=org.postgresql.Driver`,
`TEST_FLYWAY_ENABLED=true`, and `TEST_SQL_INIT_MODE=never` in the process
environment, then run `.\mvnw.cmd -B test`. Flyway applies V1 onward. Never
point this test configuration at the application or production database.

## Inventory accounting API

Inventory's existing `quantity` field remains the physical on-hand value.
Canonical products and warehouse identities are exposed as `product_id` and
`warehouse_id`; the legacy `sku` and `warehouse` fields remain available for
the current frontend.

`GET /api/inventory/{id}/stock` returns on-hand, active allocations, available
stock, confirmed remaining purchase-order quantities and inventory position.
Allocations cannot exceed on-hand stock. Updates to on-hand stock are locked
against allocations to preserve that invariant.

Create a purchase order with an active supplier, destination warehouse and
inventory lines:

```json
{
  "orderNumber": "PO-2026-001",
  "supplierId": 1,
  "warehouseId": 1,
  "expectedDelivery": "2026-12-24",
  "lines": [{"inventoryId": 1, "orderedQuantity": 100}]
}
```

Record each partial receipt with a caller-provided unique receipt reference:

```json
{
  "purchaseOrderLineId": 1,
  "receiptReference": "GRN-2026-001-A",
  "quantity": 40,
  "actualReceiptDate": "2026-12-22"
}
```

Receipt processing locks the order line and inventory row, rejects quantities
above the line's remaining amount, stores the receipt and updates physical
stock in one transaction. Duplicate receipt references return a conflict and
cannot increase stock twice. The existing shipment API remains separate from
goods receipts.

Cancel a receipt with `DELETE
/api/inventory/purchase-orders/{orderId}/receipts/{receiptId}` and JSON
`{"reason":"..."}`. Cancellation retains the receipt row, reverses its stock
effect, updates purchase-order accounting, and creates a
`GOODS_RECEIPT_REVERSAL` movement attributed to the authenticated actor. It is
rejected if removing the units would make stock negative or lower than active
allocations; a receipt cannot be cancelled twice.

`PUT /api/inventory/{id}/policy` creates or updates a policy for its effective
date. Optional quantities and lead time (in days) may remain null. It does not
generate a reorder recommendation.

`GET /api/inventory/assessments` lists per-inventory assessments;
`GET /api/inventory/{id}/assessment` returns one. Assessments report on-hand,
allocated, available, confirmed incoming, inventory position, effective policy,
forecast identity/origin, formulas, missing inputs, warnings, and reasons.
Reorder-point demand is taken only from an exact SKU, product-name, and
warehouse match with `ACTUAL` provenance over the policy lead time. A lead time
longer than seven days is unavailable rather than extrapolated. Missing
information stays null. Suggested order quantities honor minimum order and
pack size; a maximum-stock conflict is flagged explicitly.

`POST /api/inventory/{id}/assessment/review` records an eligible human decision
(`ACCEPTED`, `DEFERRED`, or `DISMISSED`) tied to the current assessment input
fingerprint. Stale and ineligible reviews are rejected. Accepting a review does
not create an order. Flyway V3 creates the review table.

`GET /api/inventory/{id}/allocations` and
`GET /api/inventory/{id}/purchase-orders` support the detail view. In DEMO,
simulated forecasts are deliberately excluded from forecast-dependent
recommendations. LIVE assessment calls actual forecast only and keeps
stock/policy evaluation available if that forecast is unavailable.

`GET /api/forecast/demand` proxies the configured FastAPI endpoint and requests
`source=actual` for LIVE use. Configure the base URL with
`AI_SERVICE_BASE_URL`; the default is `http://localhost:8001`. This proxy never
falls back to simulated results. The frontend DEMO path requests
`source=simulated` through the authenticated Spring BFF at
`GET /api/forecast/demo/demand` and requires the local
`ai-service/artifacts/demand_forecast.joblib` artifact. LIVE remains unavailable
because ACTUAL rows lack source provenance and the approved training pipeline
uses simulated data only; an actual-data training and provenance path is still
needed.

For a local stack, run FastAPI on port 8001 (the default from
`APP_PORT` in `ai-service/.env`). Spring Boot uses the same origin by default;
override it with `AI_SERVICE_BASE_URL` if the service is hosted elsewhere.
The browser uses Spring Boot for both forecast sources. FastAPI binds to
loopback and does not allow browser-origin CORS; the backend proxy calls it
server-to-server. LIVE forecasting requests actual data only and fails closed.
