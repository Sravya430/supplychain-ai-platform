# Testing & Quality Assurance

## Automated Test Suites

### 1. Backend (`backend/`)
- **Default H2 suite:** `.\mvnw.cmd -B test` — **44 tests, 0 failures, 0 errors, 0 skipped**.
  - `BackendApplicationTests` (1): Spring context load under `test` profile.
  - `BackendHardeningAndCrudTests` (6): HTTP security headers, malformed JSON / invalid path ID sanitization, supplier CRUD/email/rating/409, shipment CRUD/status/409, concurrent allocation race (exactly 1 winner), admin email validation.
  - `InventoryAccountingIntegrationTests` (16): Stock accounting, allocations, POs, partial receipts, idempotency, over-receipt rejection, rollback, cancellation/reversal, actor attribution, policy validation.
  - `InventoryAssessmentCalculatorTests` (6): Reorder point, MOQ/pack rounding, max-stock conflicts, lead time > 7 days, provenance rejection.
  - `InventoryIdentityConcurrencyTests` (1): Concurrent duplicate product/warehouse insert race.
  - `OidcSettingsGuardTest` (7): Profile/cookie/OIDC startup guard matrix.
  - `SecurityAuthorizationTests` (7): 401/403 RBAC, CSRF enforcement, disabled-user rejection, actor attribution, admin mappings.

### 2. PostgreSQL 16 Integration Validation
Run the same 44-test suite against a **fresh disposable** PostgreSQL 16 container (never against `nitisara_db`):

```powershell
$containerName = "nitisara-pg-verify-tmp"
$pw = [guid]::NewGuid().ToString("N")
docker run -d --rm --name $containerName -e POSTGRES_DB=nitisara_test -e POSTGRES_USER=nitisara_test -e POSTGRES_PASSWORD=$pw -p 127.0.0.1:55432:5432 pgvector/pgvector:pg16
$env:TEST_DB_URL = "jdbc:postgresql://127.0.0.1:55432/nitisara_test"
$env:TEST_DB_USERNAME = "nitisara_test"
$env:TEST_DB_PASSWORD = $pw
$env:TEST_DB_DRIVER = "org.postgresql.Driver"
$env:TEST_FLYWAY_ENABLED = "true"
$env:TEST_SQL_INIT_MODE = "never"
cd backend; .\mvnw.cmd -B test
```

Clear `TEST_*` variables and stop the disposable container afterward.

### 3. Frontend (`frontend/`)
- `npm test`: **18/18 passing** (`demoStore.test.js`, `demoAssessment.test.js`, `forecastMatching.test.js`).
- `npm run lint`: ESLint 10 clean (0 errors, 0 warnings).
- `npm run build`: Vite 8 production build clean.

### 4. AI Service (`ai-service/`)
- `.\.venv\Scripts\python.exe -m unittest tests.test_forecast_readiness tests.test_security_boundary -v`: **11/11 passing**.
  - Covers artifact validation, missing artifact 503, actual-history structural checks, no-fallback rule, disabled browser CORS, sanitized HTTP 500 errors, and `modelArtifactSha256: null` when absent.
- Note: `pytest`-dependent experiment/robustness/tuning test modules require installing `requirements-dev.txt` (`pytest>=8.0,<10`). They run automatically in GitHub Actions CI.

## CI Pipeline (`.github/workflows/ci.yml`)
Runs on every push and PR to `master`:
1. Frontend lint, test, build, and `npm audit --omit=dev --audit-level=high`.
2. Backend H2 tests + PostgreSQL 16 service container Flyway V1–V6 integration tests.
3. AI service `unittest` + full `pytest` suite.
4. `gitleaks` secret scan over full Git history.
5. Multi-stage Docker image builds (`backend`, `frontend`, `ai-service`).
