# Nitisara Testing and Quality Report

## Baseline

Audit commit: `ee2aa2069d5a1ff51f10a35ce175186de2c9d726`.

## Tests executed

| Area | Command | Result |
|---|---|---|
| AI | `cd ai-service && .venv/bin/python -m pytest -q` | 43 passed; 1 pandas date parsing warning |
| AI dependencies | `.venv/bin/python -m pip check` | No broken requirements |
| Backend | `cd backend && bash ./mvnw -q test` | Passed using isolated H2 test profile |
| Frontend lint | `cd frontend && npm run lint` | Passed |
| Frontend tests | `cd frontend && npm test` | 18 passed |
| Frontend build | `cd frontend && npm run build` | Passed |
| Frontend dependencies | `npm ls --depth=0` | No invalid/missing top-level package |

## Test limitations

- Backend tests use H2 in PostgreSQL compatibility mode and disable Flyway. They do not prove PostgreSQL dialect behavior, migration success, role permissions, or real pool integration.
- No PostgreSQL listener was available on 5432 or 5433. `psql` and `pg_isready` were not installed.
- PostgreSQL/Flyway verification was not performed.
- `/api/health/database`, `/api/data/*`, and FastAPI database paths were not tested against a live database.
- No live frontend-backend-AI/DB smoke test was performed.
- The model artifact is absent; artifact tests are mocked and do not prove real `joblib` loading.
- Experiment scripts were not rerun during this audit; previous known generated reports were only reviewed, not treated as test evidence.

## Quality observations

- AI tests cover evaluator, forecast, readiness, robustness, and tuning behavior.
- Frontend tests cover demo CRUD, corruption recovery, matching, and assessment behavior.
- Backend H2 tests cover inventory accounting and assessment behavior.
- There is no CI/CD workflow to make these results reproducible for every commit.
- No API contract tests (OpenAPI/JSON contract) or browser end-to-end suite are visible.

