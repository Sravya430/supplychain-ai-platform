# Spring Boot API

The Spring Boot service exposes inventory, shipment, supplier, and system
endpoints on port `8081`. The current controllers query PostgreSQL directly;
the API is not available in the no-database demo setup.

The API uses PostgreSQL through Spring JDBC and a bounded Hikari connection
pool. Flyway applies versioned migrations on startup. Configure `DB_URL`,
`DB_USERNAME`, and `DB_PASSWORD` in the process environment; defaults are
`localhost:5432/nitisara_db` and `nitisara_user`. The password has no source
code default. See the root README for Windows setup and PowerShell commands.

Build and run the test suite with:

```bash
.\mvnw.cmd test
```

Backend tests use an isolated in-memory H2 database in PostgreSQL compatibility
mode and initialize the test schema from `src/test/resources/schema-test.sql`.
They do not connect to or modify the configured PostgreSQL database. The
production Flyway migrations remain PostgreSQL migrations; V2 was separately
applied and verified against PostgreSQL 16 during this integration work.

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
`source=simulated` directly from FastAPI and requires the local
`ai-service/artifacts/demand_forecast.joblib` artifact. LIVE remains unavailable
because ACTUAL rows lack source provenance and the approved training pipeline
uses simulated data only; an actual-data training and provenance path is still
needed.

For a local stack, run FastAPI on port 8001 (the default from
`APP_PORT` in `ai-service/.env`). Spring Boot uses the same origin by default;
override it with `AI_SERVICE_BASE_URL` if the service is hosted elsewhere.
DEMO frontend forecasting calls FastAPI directly; LIVE forecasting passes
through Spring Boot and requests actual data only.
