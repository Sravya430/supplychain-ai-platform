# SupplyChain AI

SupplyChain AI is a demonstration application for inventory visibility and replenishment workflows. It combines a React interface, Spring Boot API, PostgreSQL persistence, and a separate FastAPI forecasting service.

## Problem and capabilities

Supply teams need to reconcile physical stock, allocations, confirmed incoming orders, and replenishment policy before deciding what to buy. This application demonstrates those workflows with explicit data provenance and human review.

- Inventory, shipment, and supplier management.
- Stock accounting for on-hand, allocated, available, and incoming quantities.
- Purchase orders and idempotent partial goods receipts.
- Replenishment policies, explained assessments, and recorded accept/defer/dismiss decisions. Reviews never create orders automatically.
- Seven-day demand forecast integration with explicit simulated versus actual source handling.
- DEMO mode backed by simulated browser-local data; LIVE mode backed by Spring Boot and PostgreSQL.

## Architecture and technology

| Component | Technology | Default |
|---|---|---:|
| Web application | React, Vite | `http://localhost:5173` |
| Application API | Java, Spring Boot, Spring JDBC | `http://localhost:8081` |
| Database | PostgreSQL, Flyway migrations | `localhost:5432` |
| Forecast and readiness API | Python, FastAPI | `http://localhost:8001` |

DEMO mode stores clearly labeled sample records in browser localStorage and does not require live operational records in PostgreSQL. Both DEMO and LIVE modes authenticate through the Spring Boot BFF. Forecast calls in both modes are proxied through Spring to FastAPI: DEMO requests `source=simulated` explicitly, and LIVE requests `source=actual` only. Browser direct CORS access to FastAPI is disabled.

## Quick start: DEMO

Prerequisites: Node.js and npm. No database, backend, customer data, or forecasting artifact is needed to demonstrate inventory and procurement.

```powershell
cd frontend
npm install
npm run dev
```

Open `http://localhost:5173`. Settings can restore the original simulated sample data. Optional AI health and forecast-readiness demonstrations require Python and the dependencies in `ai-service/requirements.txt`; see [AI service setup](ai-service/README.md). With the approved model artifact absent, forecast results remain unavailable while inventory workflows remain usable.

## LIVE setup

Prerequisites: Java 17 or newer, PostgreSQL, Python with the AI service dependencies, and Node.js/npm. Configure a local database and application role. Copy `.env.example` to `.env` in the repository root and set a unique strong `DB_PASSWORD` locally. Do not commit `.env` or put real credentials in shell history. Backend process variables override values from that file.

Start PostgreSQL independently, then run the backend from `backend/` so Flyway can apply the versioned schema migrations:

```powershell
cd backend
$env:SPRING_PROFILES_ACTIVE = "local"
.\mvnw.cmd spring-boot:run
```

Set `VITE_DATA_MODE=LIVE` in `frontend/.env.local`, then start the frontend with `npm run dev` from `frontend/`. LIVE uses `VITE_API_BASE_URL` for Spring Boot and `VITE_AI_API_BASE_URL` for the AI service; Spring uses `AI_SERVICE_BASE_URL` to reach FastAPI. Port 8001 is the consistent AI default. See the detailed [backend setup](backend/README.md) for database role creation and optional Docker database configuration.

## Configuration and database

The root `.env.example`, `frontend/.env.example`, and `ai-service/.env.example` contain placeholders and local defaults only. Copy them to ignored local environment files as described above and set credentials locally. Spring Boot uses `DB_URL`, `DB_USERNAME`, `DB_PASSWORD`, and `CORS_ALLOWED_ORIGIN`. Flyway migrations live in `backend/src/main/resources/db/migration`. The AI service's optional database endpoints use `DATABASE_URL`; service health/readiness and forecast-serving code do not need PostgreSQL.

## API overview

The Spring API provides inventory, stock accounting, allocations, purchase orders, receipts, replenishment policies and assessment reviews, plus shipment, supplier, status, database health, and a forecast proxy. FastAPI provides health, readiness, forecast, and optional database data endpoints. Detailed route and payload references are in the [backend README](backend/README.md) and [AI service README](ai-service/README.md).

## Engineering Documentation

- [AGENTS.md](AGENTS.md) — Engineering safety rules and conventions
- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) — System architecture and component diagram
- [docs/FINAL_ENGINEERING_AUDIT.md](docs/FINAL_ENGINEERING_AUDIT.md) — Feature-by-feature audit and completion score
- [docs/SECURITY.md](docs/SECURITY.md) — OIDC BFF, RBAC matrix, CSRF, headers, and gaps
- [docs/API_DOCUMENTATION.md](docs/API_DOCUMENTATION.md) — REST endpoint and error contract reference
- [docs/LOCAL_SETUP.md](docs/LOCAL_SETUP.md) — Windows local startup guide
- [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) — Docker, production env, backup/restore, and rollback
- [docs/TESTING.md](docs/TESTING.md) — Automated test suites and CI pipeline
- [docs/KNOWN_LIMITATIONS.md](docs/KNOWN_LIMITATIONS.md) — Current honest limitations

## Verification

```powershell
cd frontend
npm test
npm run lint
npm run build
cd ..\backend
.\mvnw.cmd test
cd ..\ai-service
python -m unittest discover -s tests -v
```

Backend tests use an isolated H2 database. AI unit tests cover artifact readiness and forecast source behavior but do not prove that a compatible model artifact can load in every environment.

## Screenshots

No verified product screenshots are currently included in the repository.

## Forecasting and known limitations

The approved Random Forest artifact at `ai-service/artifacts/demand_forecast.joblib` is intentionally excluded from Git and is currently missing. On the development Windows environment, Windows Application Control blocked a scikit-learn DLL during training. Do not bypass that control. Provision the artifact only through the documented existing training pipeline in a trusted compatible environment. Without it, forecasts are unavailable.

The current model pipeline is simulated-data-only and does not establish business accuracy. LIVE forecasts remain unavailable without verified ACTUAL history and an approved actual-data training/provenance path. There are currently zero ACTUAL demand-history rows. Forecasting is a seven-day horizon; unsupported or missing inputs are reported as unavailable. Authentication and role-based authorization are implemented through an OIDC BFF (`ADMIN`, `INVENTORY_MANAGER`, `OPERATIONS_MANAGER`, `VIEWER`); interactive browser login/logout requires provisioning a local IdP user and operator-mapped ADMIN record. The AI assistant, notifications, and system-status recording are not implemented. See [docs/KNOWN_LIMITATIONS.md](docs/KNOWN_LIMITATIONS.md) for the complete list.

## Roadmap

- Establish governed source provenance and validation for ACTUAL demand history.
- Provision and validate the approved artifact in a compatible trusted runtime.
- Add authentication and authorization before deployment with operational data.
- Define requirements before implementing the currently unimplemented assistant, notifications, search, or status-recording surfaces.

## Detailed setup and workflow

The sections below document inventory accounting, assessments, integration behavior, and a repeatable demo walkthrough.
## Inventory intelligence and forecast readiness

The inventory assessment API is available at `GET /api/inventory/assessments`
and `GET /api/inventory/{id}/assessment`. Assessments use physical on-hand
stock, active allocations, remaining confirmed purchase-order quantities, and
the effective replenishment policy. Available stock is on-hand minus active
allocations; inventory position adds remaining confirmed incoming units.
Reorder point is actual forecast demand over supplier lead time plus safety
stock. Lead times beyond the supported seven-day forecast are not extrapolated.
Minimum order quantity and pack rounding are applied to proposed quantities;
maximum-stock conflicts are reported. Assessment reviews are human decisions
stored separately and never create purchase orders.

DEMO mode keeps policies, allocations, purchase orders, receipts, and reviews
in browser-local sample data. Its forecast source is explicitly `SIMULATED`;
it is useful for demonstrating the workflow and conveys no actual-demand
accuracy. LIVE mode requests only actual demand and returns unavailable while
there are zero verified ACTUAL demand-history records. Neither mode treats a
simulated model as an actual-data model.

Flyway V3 adds persistent inventory assessment review decisions. The
assessment UI displays formula inputs, missing data, reasons, and review
eligibility. The Settings page shows database, artifact, simulated forecast,
and actual-data readiness separately. A missing Random Forest artifact keeps
the seven-day DEMO forecast unavailable while stock accounting and policy-only
assessments remain usable. See [AI service artifact provisioning](ai-service/README.md#provisioning-status)
for the approved regeneration command and current environment limitation.

## Application integration status

The React client centralizes network access in `frontend/src/services/api.js`.
Inventory, shipments and suppliers use the Spring Boot REST API in LIVE mode;
DEMO mode uses browser localStorage. Forecast requests in both DEMO and LIVE modes
pass through the authenticated Spring Boot BFF proxy; direct browser CORS access
to FastAPI is disabled. The AI service reads PostgreSQL only for its optional
`/api/data/*` and database health routes; forecasting uses generated simulated
history and a local model artifact.

Spring Boot endpoints:

| Resource | Endpoints |
|---|---|
| Inventory | `GET/POST /api/inventory`, `GET/PUT/DELETE /api/inventory/{id}` |
| Stock accounting | `GET /api/inventory/{id}/stock`, `POST /api/inventory/{id}/allocations`, `DELETE /api/inventory/{id}/allocations/{reference}` |
| Purchase orders | `POST /api/inventory/purchase-orders`, `GET /api/inventory/purchase-orders/{id}`, `POST /api/inventory/purchase-orders/{id}/receipts` |
| Replenishment policy | `GET/PUT /api/inventory/{id}/policy` |
| Shipments | `GET/POST /api/shipments`, `GET/PUT/DELETE /api/shipments/{id}` |
| Suppliers | `GET/POST /api/suppliers`, `GET/PUT/DELETE /api/suppliers/{id}` |
| Forecast proxy | `GET /api/forecast/demand` |
| Inventory assessments | `GET /api/inventory/assessments`, `GET /api/inventory/{id}/assessment`, `POST /api/inventory/{id}/assessment/review` |
| Health and status | `GET /api/health`, `/api/health/database`, `/api/status` |

Flyway V2 introduces canonical products and warehouses while preserving the
legacy inventory SKU and warehouse text fields. Existing nonblank warehouse
labels are explicitly copied into the warehouse table by migration. Inventory
quantity remains the physical on-hand quantity for compatibility. Allocations
are separate records; purchase orders and goods receipts account for confirmed
incoming units; receipts are reference-idempotent and update stock in one
transaction. Policy values are optional and are never defaulted from sample
data. Shipment status is not a receipt event. These endpoints do not calculate
reorder recommendations.

Use the PostgreSQL instance configured in the setup section above. Authentication
is required in both DEMO and LIVE. First configure the isolated local Keycloak
realm and client by following [`dev/keycloak/README.md`](dev/keycloak/README.md),
create an IdP user, and bootstrap only the verified first Nitisara administrator
with the operator procedure in [`backend/README.md`](backend/README.md). Set
`OIDC_ENABLED=true`, `OIDC_ISSUER_URI`, `OIDC_CLIENT_ID`, and
`OIDC_CLIENT_SECRET` in the backend process environment. Keep the client secret
out of frontend settings and Git. Then run the backend, AI service and frontend
in separate terminals:

```powershell
cd backend
.\mvnw.cmd spring-boot:run
```

```powershell
cd ai-service
.\.venv\Scripts\Activate.ps1
python -m app.main
```

```powershell
cd frontend
npm run dev
```

Set `VITE_DATA_MODE=LIVE` and `VITE_API_BASE_URL` in `frontend/.env.local` as
needed. The AI base URL is consistently `http://localhost:8001` by default;
set `VITE_AI_API_BASE_URL` only if the AI service is intentionally hosted
elsewhere, and set `AI_SERVICE_BASE_URL` to the same origin for Spring Boot.
Spring Boot uses `DB_URL`, `DB_USERNAME`, `DB_PASSWORD`,
`CORS_ALLOWED_ORIGINS`, and the `OIDC_*` settings. FastAPI reads `APP_PORT` and
its database settings from `ai-service/.env`. The browser calls FastAPI only
through the authenticated Spring BFF; direct browser CORS access to port 8001
is disabled. Never commit local environment files.

### Repeatable DEMO startup

DEMO business records remain simulated and browser-local, but opening the
application now requires the authenticated Spring BFF, PostgreSQL user mapping,
and local Keycloak provider. The AI service is optional; use Python with the dependencies in
`ai-service/requirements.txt` only when demonstrating AI health/readiness or
the forecast-unavailable state. Without a loadable artifact, forecasts remain
unavailable. The ignored root `.env` and `ai-service/.env` are optional for
DEMO. Copy `frontend/.env.example` to `.env.local` only when overriding its
defaults.

Terminal 1 (local Keycloak identity provider):

```powershell
docker compose --env-file dev/keycloak/.env -f dev/keycloak/compose.yml up -d
```

Terminal 2 (Spring Boot API with OIDC environment configured):

```powershell
cd backend
.\mvnw.cmd spring-boot:run
```

Terminal 3 (optional AI health/readiness and forecast demonstration):

```powershell
cd ai-service
if (-not (Test-Path .env)) { Copy-Item .env.example .env }
.\.venv\Scripts\Activate.ps1
python -m app.main
```

Terminal 4 (DEMO UI):

```powershell
cd frontend
npm install
npm run dev
```

Open `http://localhost:5173`. The demo inventory, policies, allocations,
sample order, receipts, and reviews persist in browser localStorage. The
Settings page's reset control restores the documented sample dataset.

For LIVE mode, configure PostgreSQL and the Spring API as described above,
start FastAPI with `APP_PORT=8001`, start Spring Boot with
`AI_SERVICE_BASE_URL=http://localhost:8001` (also the default), then set
`VITE_DATA_MODE=LIVE` in `frontend/.env.local`. The Settings page reports AI
health separately from artifact and actual-history readiness. Check
`http://localhost:8001/api/health/readiness` before forecasting demonstrations.

## Demo walkthrough

1. Open the dashboard and choose an inventory alert, such as Industrial Safety
   Gloves at Bangalore Warehouse.
2. Confirm on-hand 24, allocated 2, available 22, and incoming 0. Its
   configured zero-day lead policy allows a policy-only simulated assessment;
   inspect the formula, policy and recommendation explanation.
3. Accept or defer the recommendation. The decision is saved in DEMO browser
   storage; it does not create an order or change stock.
4. Create a purchase order explicitly with an active supplier. Confirm that
   inventory remains unchanged and incoming quantity increases by the ordered
   quantity.
5. Record a partial goods receipt. Physical on-hand and available increase by
   the received amount, remaining incoming decreases by that amount, and the
   purchase order remains partially received. The assessment explains that
   no actual forecast is available for any positive lead time.
6. Open Demand Forecast and Settings. With the artifact absent, DEMO forecast
   availability must read as unavailable while the inventory workflow remains
   usable. No simulated forecast is presented as actual demand.

The same workflow can be restored to its original controlled sample records
from Settings. All displayed demo entities are simulated; never populate DEMO
records with customer data.

Current limitations: the AI database health and synthetic demand-history
summary are reachable, but the history table currently contains no records;
the serving forecast endpoint returns 503 when
`ai-service/artifacts/demand_forecast.joblib` is absent. Even when provisioned,
the current forecast implementation generates simulated history locally and
does not derive predictions from those PostgreSQL history rows. The AI
Assistant page, notifications, global search and system-status recording are
not implemented. LIVE demand forecasting remains unavailable: no valid,
source-verified ACTUAL demand history is available, and the approved model was
trained only on simulated data. The restored DEMO artifact does not make LIVE
available. Keep the app-authentication environment and IdP client-secret
provisioning local; the repository has no committed default credentials.
