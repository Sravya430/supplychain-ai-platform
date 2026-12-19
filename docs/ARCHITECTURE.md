# Nitisara Architecture

## System Overview

Nitisara follows a Backend-for-Frontend (BFF) architecture with strict data provenance separation between `DEMO` (browser-local simulated business data) and `LIVE` (PostgreSQL-backed operational data).

```mermaid
flowchart LR
  Browser["React + Vite UI (5173)"] -->|"Opaque Session Cookie + X-XSRF-TOKEN"| BFF["Spring Boot 4.2.1 BFF (8081)"]
  BFF -->|"OIDC Auth Code + PKCE S256"| IdP["Keycloak 26.8.3 / OIDC Provider (8180)"]
  BFF -->|"Spring JDBC + HikariCP (Flyway V1-V6)"| DB["PostgreSQL 16 (5432)"]
  BFF -->|"RestClient (3s connect / 5s read timeout)"| AI["FastAPI AI Service (8001, internal/loopback)"]
  AI -.->|"Optional read-only /api/data/*"| DB
```

## Components

### 1. Frontend (`frontend/`)
- React 19.3, Vite 8.4, Lucide icons.
- Centralized API client in `frontend/src/services/api.js` handles credentials, CSRF header (`X-XSRF-TOKEN`), `401` session-expiry events, and explicit `DEMO` vs `LIVE` routing.
- `AuthContext.jsx` checks `/api/auth/config` and `/api/auth/session`, rendering `AuthGate` when loading, unconfigured, unavailable, or anonymous.
- Global quick search (`Navbar.jsx`) searches across Inventory, Shipments, and Suppliers.
- Role-aware controls hide mutations the signed-in user cannot execute; backend authorization remains authoritative.

### 2. Backend (`backend/`)
- Java 21 runtime (target release 17), Spring Boot `4.2.1`, Spring JDBC, Flyway, Spring Security OAuth2 Client, Actuator (`health` only, details hidden).
- `SecurityConfiguration` enforces deny-by-default authorization, exact-origin credentialed CORS, CSRF, session fixation rotation, `30m` idle timeout, hardened security headers (`CSP`, `Referrer-Policy`, `Permissions-Policy`, `X-Content-Type-Options`, `X-Frame-Options`), and `OidcSettingsGuard`.
- `RefreshAppAuthoritiesFilter` reloads local roles and enablement status from PostgreSQL on every request so role revocation and account disablement apply immediately.
- `GlobalExceptionHandler` normalizes errors to sanitized JSON `{ "status": ..., "detail": ... }` without leaking stack traces or SQL.
- `AiServiceClientConfiguration` configures shared `RestClient` timeouts (`3s` connect, `5s` read) for `ForecastController`, `AiServiceController`, and `InventoryAssessmentController`.

### 3. Database (`PostgreSQL 16` + Flyway V1–V6)
Schema is managed exclusively via versioned Flyway migrations under `backend/src/main/resources/db/migration/`:
- **V1**: `inventory`, `shipments`, `suppliers`, `system_status`, `demand_history`.
- **V2**: Canonical `products` and `warehouses`, composite FK `(sku, product_id)`, `inventory_allocations`, `purchase_orders`, `purchase_order_lines`, `goods_receipts`, `replenishment_policies`.
- **V3**: `inventory_assessment_reviews` (immutable assessment key fingerprint + human decision).
- **V4**: `app_users` (keyed by immutable `(oidc_issuer, oidc_subject)`), `app_user_roles`, `app_security_audit`, `application_audit_events`.
- **V5**: `inventory_movements` append-only stock ledger with delta and non-zero checks.
- **V6**: In-place receipt cancellation columns and `GOODS_RECEIPT_REVERSAL` movement type.

### 4. AI / ML Service (`ai-service/`)
- Python 3.12, FastAPI `0.168.1`, pinned dependencies in `requirements.txt`.
- Browser CORS is disabled (`allow_origins=[]`); all browser calls pass through the Spring Boot BFF.
- `load_model()` fails closed unless `demand_forecast.joblib` matches expected feature columns, estimator type (`RandomForestRegressor`), hyperparameters, `SIMULATED` training origin, and exact Python/scikit-learn/joblib/NumPy/pandas versions.
- `GET /api/health/readiness` reports artifact presence, SHA-256 checksum (computed safely on raw bytes without unpickling), loadability, and `ACTUAL` demand-history counts separately.
- `GET /api/forecast/demand?source=actual` never falls back to simulated data and returns HTTP `503` until verified `ACTUAL` history and an approved actual-data model exist.
