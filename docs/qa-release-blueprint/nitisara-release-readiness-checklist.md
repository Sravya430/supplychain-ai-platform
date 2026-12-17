# Nitisara Release Readiness Checklist

## Controlled DEMO release

| Item | Required evidence | Status |
|---|---|---|
| Git synchronized | Remote commit verified | Unaffected by this QA |
| DEMO reset | LocalStorage reset restores baseline | Existing unit test; browser confirmation needed |
| Inventory/PO/receipt/allocations | H2 unit/integration suite pass | H2 only |
| PostgreSQL | Dedicated DB available; Flyway V1-V3 applied | Blocked/owner laptop |
| Application runtime | Frontend, Spring and FastAPI started in approved environment | Not started in this assignment |
| Model artifact | Valid approved simulated-data artifact or explicit missing-artifact state | Blocked |
| Forecast provenance | UI shows SIMULATED | Implemented |
| Browser smoke | Dashboard, inventory, supplier, shipment, forecast and settings | Not executed by this QA |
| Responsive behavior | Desktop/tablet/mobile review | Not executed |
| Placeholder disclosure | AI Assistant, search and notifications clearly unavailable | Implemented/needs acceptance |

## LIVE/restricted release

| Item | Required evidence | Status |
|---|---|---|
| Authentication | OIDC/session + authorization matrix | P0 missing |
| PostgreSQL role/database | Dedicated/approved environment | Not verified |
| Flyway | validate and migration history | Not verified |
| Health | backend/AI/database readiness | Needs runtime |
| ACTUAL data | Source provenance and continuous verified records | Missing |
| Forecast model | Approved actual-data model artifact | Missing/unsupported |
| LIVE forecast | Never silently fallback to simulated | Partially enforced by code |
| HTTPS/TLS | Deployment configuration | Not present |
| Secrets | Environment/secret manager | Placeholder-only configuration |
| Rate limits | Auth, writes, forecast and assessments | Missing |
| Audit log | Actor/decision/mutation trail | Missing |
| CI/CD | Automated tests, builds and SCA | Missing |

## Automated first

1. Inventory, supplier, allocation, PO and receipt unit/API tests.
2. Assessment boundary calculations.
3. Forecast source and no-fallback tests.
4. Frontend demoStore and matching tests.
5. Frontend lint/build.
6. Contract tests for Spring and FastAPI JSON shapes.

## PostgreSQL required

- Flyway migration and history.
- Unique constraints and foreign keys.
- Transaction/rollback behavior.
- PostgreSQL role permissions.
- Hikari pool behavior.
- Health endpoint and PG read/write smoke.
- Timezone/date behavior.

## Artifact required

- DEMO `joblib` generation/loading.
- Runtime-compatible model.
- Feature schema and runtime metadata.
- Forecast visualization.

## Actual demand required

- LIVE forecast success.
- Actual inventory assessment reorder quantities.
- Forecast source provenance.
- Long enough continuous SKU/warehouse history.

