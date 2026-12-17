# Nitisara QA Executive Summary

## Baseline recorded

- Application-source baseline used for this QA design: `ee2aa2069d5a1ff51f10a35ce175186de2c9d726`.
- At final inventory, local HEAD was `486ee55be7c224b1234674881eca99fa62f27e9c` on `docs/secondary-engineering-audit`, adding secondary-audit documentation only.
- The QA reports were written outside the repository. This QA task made no Git, source, database, Docker, model, or configuration changes.

## Current implemented functionality

- React/Vite DEMO and LIVE provider switch.
- Inventory CRUD and warehouse-aware inventory records.
- Stock accounting for on-hand, allocations, incoming and inventory position.
- Purchase orders and goods receipts.
- Partial receipt and idempotency checks.
- Replenishment policy CRUD and deterministic assessment calculator.
- Assessment review persistence; reviews do not create purchase orders.
- Shipment and supplier CRUD.
- Dashboard/analytics/forecast/settings views.
- FastAPI synthetic forecast and readiness endpoints.
- AI and backend no-silent-fallback behavior for missing actual provenance.

## Incomplete functionality

- Authentication and authorization.
- Live actual-demand forecasting.
- CI/CD and application containers.
- AI Assistant.
- URL routing/deep links.
- Shipment event history and supplier performance.
- User search and notifications.
- PostgreSQL runtime/Flyway verification.
- Production model artifact and provenance.

## Test first

1. Empty-state and unavailable-state behavior.
2. Stock invariants and allocation limits.
3. Receipt transaction integrity and duplicate references.
4. PO/supplier/warehouse validation.
5. Assessment calculation boundaries.
6. LIVE forecast no-fallback behavior.
7. CORS and unauthorized-write behavior once an auth layer exists.

## Controlled DEMO blockers

- No valid model artifact may be required if the demo explicitly presents forecast unavailable; a valid simulated artifact enables full visual testing.
- PostgreSQL is not required for DEMO browser workflows.
- Application services and browser should be started on the implementation owner's primary laptop.
- Synthetic scenarios in this report must not be inserted into PostgreSQL.

## Production blockers

- Authentication/authorization.
- Verified PostgreSQL and Flyway.
- Source-verified actual demand.
- Production-approved model artifact and model governance.
- Secure secret handling, rate limiting, audit logging and CI/CD.

## Automation readiness

Readily automated:

- Unit/API validation.
- Inventory, receipt, allocation, policy and assessment calculations.
- DEMO store and forecast matching.
- Frontend build/lint/tests.
- AI actual-history/requisite/artifact checks.

Requires PostgreSQL:

- Migration history.
- Constraint and FK behavior.
- Real transaction concurrency and rollback.
- Hikari and connection health.
- Live API and health endpoints.

Requires valid AI artifact:

- DEMO forecast generation.
- Real model loading and runtime compatibility.
- Forecast visualization from model output.

Requires actual demand history:

- LIVE forecast success.
- Forecast-dependent reorder calculation.
- Forecast accuracy and source provenance.

No acceptance tests were executed while producing this plan. These are design documents for the primary laptop to execute after implementation is stable.
