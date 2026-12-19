# AGENTS.md — Engineering Guidelines for Nitisara

This guide helps human engineers and coding agents make safe, consistent changes to Nitisara.

## Repository Layout

- `frontend/`: React 19 + Vite 8 application (default port `5173`). All HTTP requests go through `frontend/src/services/api.js`.
- `backend/`: Java 21 (compile target 17) + Spring Boot `4.2.1` + Spring JDBC + Spring Security OAuth2 Client BFF + Flyway V1–V6 (default port `8081`).
- `ai-service/`: Python 3.12 + FastAPI `0.168.1` + scikit-learn `1.10.0` (default loopback `127.0.0.1:8001`). Browser CORS is intentionally disabled.
- `dev/keycloak/`: Separate, disposable local Keycloak `26.8.3` development Compose setup (`127.0.0.1:8180`).
- `database/`: Database role bootstrap SQL and empty legacy init placeholder (schema is owned solely by Flyway).
- `docs/`: Architecture, security, API, testing, deployment, local setup, audit, and QA docs.
- `.github/workflows/ci.yml`: Least-privilege CI workflow.

## Non-Negotiable Safety Rules

1. **Never edit applied Flyway migrations** (`V1`–`V6`). Add a new versioned migration (`V7__...sql`) for schema changes.
2. **Never run destructive commands against existing databases or volumes** (`supplychain-postgres`, `nitisara_postgres_data`, `nitisara_db`). Use disposable containers and `TEST_*` environment overrides for PostgreSQL tests.
3. **Never commit secrets** (`.env`, client secrets, database passwords, tokens).
4. **Preserve fail-closed security defaults**:
   - OIDC must stay enabled in every active profile except the single `test` profile.
   - Secure session/CSRF cookies are mandatory unless the single active profile is `local` (or `test`).
   - Do not expose FastAPI directly to browser CORS; all browser traffic passes through the Spring Boot BFF.
5. **Preserve AI provenance honesty**:
   - Do not silently fall back from `ACTUAL` to `SIMULATED` demand forecasts.
   - Do not fabricate predictions or commit unverified `joblib` artifacts.
   - Keep `ai-service/artifacts/demand_forecast.joblib` ignored in Git.
6. **Inventory accounting invariants**:
   - `availableStock = onHand - allocated`
   - `inventoryPosition = onHand - allocated + confirmedIncoming`
   - On-hand quantity cannot be modified via `PUT /api/inventory/{id}`; use adjustments, goods receipts, or receipt cancellations inside row-locked transactions.

## Verification Commands

```powershell
# Frontend
cd frontend; npm run lint; npm test; npm run build

# Backend (H2 isolated in-memory)
cd backend; .\mvnw.cmd -B test

# AI service (no pytest required for core boundary & readiness tests)
cd ai-service; .\.venv\Scripts\python.exe -m unittest tests.test_forecast_readiness tests.test_security_boundary -v
```
