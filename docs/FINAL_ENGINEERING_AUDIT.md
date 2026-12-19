# Nitisara — Final Engineering Audit

**Audit date:** 2026-12-19  
**Repository:** `https://github.com/Sravya430/supplychain-ai-platform`  
**Primary branch (`master`):** `5a9ef7231533798c9de86aa17a6dc890b24f0c26` (`security: harden OIDC profile and session cookie requirements`)  
**Engineering branch:** `feature/nitisara-final-completion`  
**Auditor:** Principal Engineer / Technical Owner

---

## 1. Repository Architecture Map

| Layer | Technology | Path | Default Port | Key Modules |
|---|---|---|---:|---|
| Frontend | React 19.3, Vite 8.4, Lucide icons | `frontend/` | `5173` | `App.jsx`, `AuthContext.jsx`, `api.js`, `Dashboard`, `Inventory`, `Shipments`, `Suppliers`, `Analytics`, `DemandForecast`, `Settings`, `AdminUsers`, `ResourceManagement` |
| Backend (BFF & API) | Java 21 (target 17), Spring Boot 4.2.1, Spring JDBC, Spring Security OAuth2 Client, Flyway | `backend/` | `8081` | `SecurityConfiguration`, `AuthenticationController`, `AdminUserController`, `AppUserService`, `MappedOidcUserService`, `InventoryController`, `InventoryAccountingController`, `InventoryAssessmentController`, `InventoryAssessmentCalculator`, `ShipmentController`, `SupplierController`, `ForecastController`, `AiServiceController`, `HealthController`, `SystemStatusController` |
| Database | PostgreSQL 16.16 (`pgvector/pgvector:pg16`), Flyway V1–V6 | `backend/src/main/resources/db/migration/` | `5432` | 19 relations including `inventory`, `products`, `warehouses`, `inventory_allocations`, `inventory_movements`, `purchase_orders`, `purchase_order_lines`, `goods_receipts`, `replenishment_policies`, `inventory_assessment_reviews`, `suppliers`, `shipments`, `demand_history`, `system_status`, `app_users`, `app_user_roles`, `app_security_audit`, `application_audit_events`, `flyway_schema_history` |
| Identity Provider (Dev) | Keycloak 26.8.3 (disposable loopback-only) | `dev/keycloak/` | `127.0.0.1:8180` | Realm `nitisara-dev`, confidential client `nitisara-bff`, PKCE S256 |
| AI / ML Service | Python 3.12, FastAPI 0.168, scikit-learn 1.10, pg8000 | `ai-service/` | `127.0.0.1:8001` | `app/main.py`, `app/forecast.py`, `app/api/health.py`, `app/api/data.py`, `app/ml/forecast_service.py`, `app/ml/demand_forecasting.py`, `app/ml/demand_features.py` |
| Infrastructure | Docker Compose (PostgreSQL + legacy external volume `nitisara_postgres_data`) | `docker-compose.yaml`, `dev/keycloak/compose.yml` | — | **Baseline:** No Dockerfiles for app services; no `.github/workflows/` |

### Existing Baseline Verification Evidence (2026-12-19, commit `5a9ef72`)

- **Backend H2 suite (`.\mvnw.cmd -B test`):** 38 tests run, 0 failures, 0 errors, 0 skipped.
- **Frontend (`npm test`, `npm run lint`, `npm run build`):** 18/18 tests passed, ESLint clean, Vite build succeeded (`dist/assets/index-BGosJYBZ.js`, 326.68 kB).
- **AI service (`unittest`):** 9/9 tests passed (`test_forecast_readiness`, `test_security_boundary`). `pytest` is not installed in `ai-service/.venv`.
- **PostgreSQL `supplychain-postgres` (`nitisara_db`, read-only):** Healthy, Flyway V1–V6 all `success = t`, 19 tables owned by `nitisara_user`.
- **Model artifact (`ai-service/artifacts/demand_forecast.joblib`):** Absent (directory does not exist); LIVE forecast remains honestly disabled (HTTP 503).

---

## 2. Feature-by-Feature Baseline Audit

| Feature | Implementation | Integration | Tests | Status |
|---|---|---|---|---|
| **Auth: OIDC BFF login & PKCE S256** | Spring Security OAuth2 Client + Keycloak 26.8.3 dev realm/client | Configured; discovery verified in Phase J; interactive browser login/logout unverified without mapped user | Mocked OIDC tests (7) | PARTIALLY COMPLETE |
| **Auth: OIDC startup guard & cookie policy** | `SecurityConfiguration.OidcSettingsGuard` (commit `5a9ef72`) | Active in Spring Boot startup | `OidcSettingsGuardTest` (7/7) | COMPLETE |
| **Auth: CSRF & exact-origin CORS** | `CookieCsrfTokenRepository` + `X-XSRF-TOKEN` + exact allowlist | Wired in `api.js` and `SecurityConfiguration` | Tested in `SecurityAuthorizationTests` | COMPLETE |
| **Auth: RBAC (4 roles, DB-reloaded)** | `ADMIN`, `INVENTORY_MANAGER`, `OPERATIONS_MANAGER`, `VIEWER`; `RefreshAppAuthoritiesFilter` | Enforced server-side and reflected in UI | `SecurityAuthorizationTests` (7/7) | COMPLETE |
| **Admin user-mapping management** | `AdminUserController` + `AppUserService` + `AdminUsers.jsx` | Wired to `/api/admin/users/**`; multi-select lacks Save button UX | Backend tested; no frontend test | PARTIALLY COMPLETE |
| **Dashboard & KPIs** | `Dashboard.jsx` computing live/demo stock, shipment, supplier, assessment metrics | Wired to `api.js` | No component test | COMPLETE |
| **Inventory CRUD & identity** | `InventoryController` + `products`/`warehouses` canonical identity | Wired in `Inventory.jsx`; `sku` not trimmed on insert/update; missing search/filter/sort in UI | `InventoryIdentityConcurrencyTests` (1) | PARTIALLY COMPLETE |
| **Inventory stock accounting** | On-hand − allocated, confirmed incoming, inventory position | Wired in `Inventory.jsx`; row-locked transactions | `InventoryAccountingIntegrationTests` (16) | COMPLETE |
| **Inventory movements & manual adjustments** | Flyway V5 ledger + `POST /api/inventory/{id}/adjustments` | Wired in LIVE mode; movement history expandable | Backend integration tested | COMPLETE |
| **Purchase orders & partial receipts** | `POST /api/inventory/purchase-orders`, `POST .../receipts`, `DELETE .../receipts/{id}` | Wired; multi-line PO lock order not sorted (theoretical deadlock); receipt cancel uses `window.prompt` | Backend integration tested | PARTIALLY COMPLETE |
| **Replenishment policies & assessments** | `InventoryAssessmentCalculator` + policy endpoints + reviews (V3) | Wired; MOQ/pack inputs allow `0` in UI despite DB `> 0` check; raw FastAPI error body leaked in reason | `InventoryAssessmentCalculatorTests` (6) | PARTIALLY COMPLETE |
| **Shipments CRUD & status** | `ShipmentController` + `Shipments.jsx` + `ResourceManagement.jsx` | Wired; no sorting/pagination; no `DuplicateKeyException` -> 409 handler; date edit value needs slicing | No dedicated CRUD test | PARTIALLY COMPLETE |
| **Suppliers CRUD & status** | `SupplierController` + `Suppliers.jsx` + `ResourceManagement.jsx` | Wired; no sorting/pagination; no `DuplicateKeyException` -> 409 handler; email/phone validation weak | No dedicated CRUD test | PARTIALLY COMPLETE |
| **Analytics page** | `Analytics.jsx` (CSS charts, warehouse/category/status/rating breakdowns) | Wired to `api.js` | No component test | COMPLETE |
| **Demand Forecast UI** | `DemandForecast.jsx` (SVG 7-day chart + identity match) | Proxied via Spring BFF; keyed by SKU only instead of SKU+warehouse | `forecastMatching.test.js` (10) | PARTIALLY COMPLETE |
| **Global Navbar search** | `Navbar.jsx` `<input placeholder="Search anything ..."/>` | Dead input (no handler) | None | NOT IMPLEMENTED |
| **Notifications** | `Navbar.jsx` bell button | Honestly disabled with tooltip | None | NOT IMPLEMENTED |
| **AI Assistant** | Placeholder branch in `App.jsx`, hidden in `Sidebar.jsx` | Not exposed in UI | None | NOT IMPLEMENTED |
| **Settings & service health** | `Settings.jsx` | Hidden from non-ADMIN in `Sidebar.jsx`; stale DEMO backend label | None | PARTIALLY COMPLETE |
| **Backend global exception handling** | None (relies on Spring Boot default error responses) | Concurrent duplicate races / bad JSON can produce inconsistent errors | None | NOT IMPLEMENTED |
| **Backend outbound HTTP timeouts** | `RestClient.create(aiBaseUrl)` in 3 controllers | No connect/read timeout configured | None | BROKEN |
| **AI FastAPI forecasting & readiness** | `forecast_service.py` strict fail-closed checks + `health.py` | Proxied by Spring BFF; browser CORS disabled; `data.py` leaks 500 exception strings; no SHA-256 readiness field | 9/9 `unittest` pass | PARTIALLY COMPLETE |
| **AI model artifact (`demand_forecast.joblib`)** | Ignored in Git; currently absent | Fails closed (HTTP 503); LIVE never falls back to SIMULATED | Mocked tests only | BLOCKED |
| **Docker containerization** | PostgreSQL + Keycloak dev Compose only | Missing backend/frontend/ai-service Dockerfiles and full-stack Compose profile | Not built | NOT IMPLEMENTED |
| **GitHub Actions CI/CD** | None (`.github/workflows/` absent) | No automated lint/build/test/SCA/secret scan | None | NOT IMPLEMENTED |
| **Documentation** | Phase J & QA docs accurate; root `README.md` has stale contradictions | Missing `AGENTS.md`, `ARCHITECTURE.md`, `SECURITY.md`, `DEPLOYMENT.md`, `LOCAL_SETUP.md`, `API_DOCUMENTATION.md`, `TESTING.md`, `KNOWN_LIMITATIONS.md` | N/A | PARTIALLY COMPLETE |

---

## 3. Baseline Objective Completion Score

Using the required weighting:

| Workstream | Weight | Baseline Score | Weighted Points | Evidence Summary |
|---|---:|---:|---:|---|
| Frontend | 20% | 78% | 15.60 | Working React 19 app, 18 tests, clean lint/build; missing Inventory search/filter/sort, table pagination/sorting, dead Navbar search, minor UX bugs |
| Backend | 20% | 82% | 16.40 | Strong JDBC/Flyway/accounting/audit architecture, 38 tests; missing global exception handler, RestClient timeouts, DTO trimming/lock ordering, raw upstream error leakage |
| Database | 10% | 90% | 9.00 | PostgreSQL 16.16 healthy, Flyway V1–V6 verified, strong constraints/indexes; needs backup/restore docs & automated migration validation |
| Security | 15% | 78% | 11.70 | OIDC BFF + PKCE S256, startup guard, CSRF, CORS, RBAC, append-only audit; needs HTTP security headers, FastAPI error sanitization, CI secret/SCA scans, real IdP browser test |
| AI/ML | 10% | 65% | 6.50 | Strict provenance & fail-closed design, 9 tests; missing artifact (blocked on Windows DLL policy), unpinned `requirements.txt`, leaked 500 strings in `data.py`, missing SHA-256 readiness |
| DevOps | 10% | 30% | 3.00 | Only PostgreSQL & Keycloak dev Compose exist; no app Dockerfiles, no full-stack Compose, no GitHub Actions workflows |
| Testing & QA | 10% | 72% | 7.20 | 38 backend + 18 frontend + 9 AI tests pass; missing concurrency allocation, global error, timeout, CRUD, and CI tests |
| Documentation | 5% | 45% | 2.25 | Good Phase J docs; contradictory `README.md`; 8 required handover docs missing |
| **Total** | **100%** | — | **71.65%** | **Baseline: ~72%** |

---

## 4. Critical Blockers & Remaining Risks Identified

1. **Unverified model artifact / missing `ACTUAL` demand provenance** — intentionally remains disabled (HTTP 503). No fabricated predictions allowed.
2. **Interactive browser OIDC login/logout with a real Keycloak user** — requires operator-created realm user and one-time `bootstrap-admin.sql` execution (not performed silently).
3. **Missing Dockerfiles & CI/CD workflows** — major DevOps gap to close in this engineering cycle.
4. **Missing backend resilience & error sanitization** — `RestClient` timeouts, global `@RestControllerAdvice`, FastAPI `data.py` error sanitization.
5. **Frontend usability defects** — Inventory search/filter/sort, ResourceManagement sorting/pagination/date-slicing/accessibility, Navbar search, AdminUsers multi-role UX, MOQ/pack `min="1"`, DemandForecast composite key.

---

## 5. Post-Implementation Score & Verification

Updated after engineering execution on branch `feature/nitisara-final-completion`:

### Verified Test & Build Evidence (2026-12-19)
- **Backend H2 suite (`.\mvnw.cmd -B test`):** **44 tests run, 0 failures, 0 errors, 0 skipped** (up from 38).
- **Backend PostgreSQL 16.16 suite (fresh disposable container, Flyway V1–V6):** **44 tests run, 0 failures, 0 errors, 0 skipped**.
- **Frontend (`npm test`, `npm run lint`, `npm run build`):** **18/18 tests passing**, ESLint clean (0 warnings, 0 errors), Vite build clean (`dist/assets/index-BH67CcGE.js`, 336.05 kB).
- **AI service (`unittest`):** **11/11 tests passing** (up from 9; covers disabled CORS, sanitized HTTP 500 error responses, missing-artifact SHA-256 `null`, readiness, and no-fallback rules).
- **Docker Compose validation:** `docker compose --env-file .env.example --profile full-stack config --quiet` passed; fail-closed required OIDC variables confirmed.
- **Secret scan:** `git grep` scan for private keys/cloud/GitHub tokens found zero committed secrets.

### Recalculated Completion Score

| Workstream | Weight | Baseline | Final | Weighted Points | Key Improvements Delivered |
|---|---:|---:|---:|---:|---|
| Frontend | 20% | 78% | 92% | 18.40 | Wired global Navbar search, Inventory search/filter/sort, ResourceManagement sorting/pagination/a11y/date slicing/Escape modal/notices, AdminUsers checkbox role editor, MOQ/pack `min=1`, DemandForecast SKU+warehouse key, Settings visible to all roles, guarded DEMO calls, fresh CSRF on logout |
| Backend | 20% | 82% | 95% | 19.00 | `GlobalExceptionHandler` (no stack/SQL leakage, 409 on races), shared `RestClient` timeouts (`3s`/`5s`), sanitized upstream errors, deadlocks prevented via sorted PO line locking, trimmed & length-validated DTOs, graceful shutdown |
| Database | 10% | 90% | 95% | 9.50 | Re-validated Flyway V1–V6 + all 44 tests on fresh PostgreSQL 16.16; backup/restore runbook documented; `nitisara_db` preserved untouched |
| Security | 15% | 78% | 90% | 13.50 | Hardened HTTP headers (`CSP`, `Referrer-Policy`, `Permissions-Policy`, `nosniff`, `DENY`), Actuator locked down, error masking in Spring & FastAPI, `gitleaks` CI scan, verified email format checks (interactive IdP browser test remains operator-pending) |
| AI/ML | 10% | 65% | 80% | 8.00 | Pinned `requirements.txt` (including `joblib`), sanitized `/api/data/*` 500 responses, `modelArtifactSha256` readiness reporting, `settings.APP_ENV` fix, added security unit tests (model artifact intentionally absent / LIVE honestly 503) |
| DevOps | 10% | 30% | 85% | 8.50 | Added multi-stage Dockerfiles + `.dockerignore` + hardened Nginx config, opt-in `full-stack` Compose profile, and full least-privilege `.github/workflows/ci.yml` (frontend, backend H2+PG16, AI, gitleaks, Docker builds) |
| Testing & QA | 10% | 72% | 88% | 8.80 | Added 6 backend hardening/CRUD/concurrent-allocation tests (44 total H2 & PG16) and 2 AI security boundary tests (11 total); CI runs full `pytest` suite |
| Documentation | 5% | 45% | 95% | 4.75 | Created `AGENTS.md`, `ARCHITECTURE.md`, `FINAL_ENGINEERING_AUDIT.md`, `SECURITY.md`, `DEPLOYMENT.md`, `LOCAL_SETUP.md`, `API_DOCUMENTATION.md`, `TESTING.md`, `KNOWN_LIMITATIONS.md`, and corrected stale `README.md` contradictions |
| **Total** | **100%** | **71.65%** | — | **90.45%** | **+18.80 percentage points** |

### Acceptance Criteria Status

- [x] Frontend builds (`vite build`), lints cleanly, and passes tests (18/18).
- [x] Backend compiles and passes unit/integration tests on H2 (44/44).
- [x] Flyway migrations V1–V6 validate on fresh PostgreSQL 16.16 (44/44).
- [x] Core inventory accounting, concurrent allocation race safety, supplier CRUD, and shipment CRUD verified.
- [x] Authentication startup guard (`OidcSettingsGuard`), RBAC, CSRF, and hardened HTTP headers verified.
- [x] FastAPI AI service passes boundary/readiness tests (11/11); unverified model artifacts remain disabled (`503`).
- [x] Dockerfiles, opt-in `full-stack` Compose profile, and `.github/workflows/ci.yml` implemented and Compose syntax validated.
- [x] Existing `supplychain-postgres` and `nitisara_postgres_data` preserved untouched.
- [x] Documentation complete and consistent with actual code.
- [ ] Interactive browser OIDC login/logout against a real mapped Keycloak user *(requires operator-created realm user and one-time `bootstrap-admin.sql` execution)*.
- [ ] Remote CI workflow run on GitHub *(awaits push & pull request on GitHub)*.

