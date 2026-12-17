# Nitisara Prioritized Improvement Roadmap

## P0

### 1. Add authentication and authorization

- **Evidence:** all REST controllers are publicly accessible and no Spring Security dependency/configuration exists.
- **Impact:** any network peer can mutate supply-chain data or request sensitive operational records.
- **Solution:** add authenticated sessions or OIDC/JWT, role/permission policies, CSRF protection, and per-request actor/audit context.
- **Dependencies:** choose identity provider and deployment model.
- **Testing:** authorization matrix, negative tests for every write/read endpoint, integration tests with H2/PostgreSQL.
- **Estimated complexity:** High.

### 2. Gate production actual forecasts and replenishment recommendations

- **Evidence:** [forecast_service.py](/Users/sravyavarada/supplychain-ai-platform/ai-service/app/ml/forecast_service.py:203) refuses actual forecasts unless provenance and a matching training pipeline exist.
- **Impact:** LIVE inventory assessments cannot provide approved forecast-dependent reorder quantities.
- **Solution:** define source-verification evidence, ingest governed actual demand, retrain/validate, and only then enable LIVE forecast/reorder authority.
- **Dependencies:** database migration for provenance, data quality, independent holdout, model governance.
- **Testing:** provenance, continuity, duplicate, stockout-censoring, and rolling-origin tests.
- **Estimated complexity:** High.

## P1

### 3. Establish PostgreSQL/Flyway verification

- **Evidence:** migration files exist, but no PostgreSQL listener or verified Flyway history is available.
- **Impact:** migration conflicts or PostgreSQL-specific SQL defects can block startup.
- **Solution:** create a dedicated disposable PostgreSQL test database or controlled integration profile; run validate/migrate and real integration tests.
- **Dependencies:** database environment; never use a destructive reset against existing data.
- **Testing:** Flyway history, V1-V3 apply/validate, required table/role/query tests, rollback/write tests.
- **Estimated complexity:** Medium.

### 4. Add backend service/repository and typed API boundaries

- **Evidence:** controllers contain SQL, locks, transaction logic, and mutable maps.
- **Impact:** slow change cycles and inconsistent API contracts.
- **Solution:** extract services/repositories/DTOs and establish stable snake/camel or consistently camelCase JSON schemas.
- **Testing:** service unit tests and API contract tests.
- **Estimated complexity:** High.

### 5. Add CI/CD and application containerization

- **Evidence:** no GitHub Actions workflow or application Dockerfiles.
- **Impact:** commits may bypass tests and deployment becomes machine-dependent.
- **Solution:** CI jobs for lint/test/build; separate non-secret application image builds and SBOM.
- **Dependencies:** stable database test setup.
- **Estimated complexity:** Medium.

### 6. Pin and govern dependencies

- **Evidence:** Python requirements are unpinned and Maven uses Spring Boot snapshot dependencies.
- **Impact:** irreproducible builds and supply-chain risk.
- **Solution:** lock tested package versions and use stable Spring Boot releases.
- **Testing:** clean-environment builds and lock-file checks.
- **Estimated complexity:** Medium.

### 7. Secure model artifact distribution

- **Evidence:** joblib pickle loading, exact runtime matching, no checksum/signature/registry.
- **Impact:** artifact tampering or inconsistent training/serving metadata.
- **Solution:** signed or hashed artifacts, model registry/run IDs, allowlisted artifact locations, rollback.
- **Estimated complexity:** Medium.

## P2

1. Split monolithic inventory page into workflow components/hooks.
2. Replace state-only routing with React Router and deep links.
3. Implement global search and notification scope or remove fake UI.
4. Add pagination/filtering and consistent API DTOs.
5. Centralize structured logging, tracing, metrics, and audit events.
6. Add AI service and Spring RestClient timeouts plus circuit-breaker/fallback semantics.
7. Add CSS/viewport and accessibility end-to-end testing.
8. Improve ML with hierarchy, missing-demand treatment, confidence intervals, and independent holdouts.
9. Add CI coverage thresholds only after a failure-safe baseline is defined.

## P3

1. Remove or clearly label static profile and navbar placeholders.
2. Improve table and form density, keyboard navigation, and small-screen layouts.
3. Add OpenAPI documentation and contract versioning.
4. Add generated report retention policy for large JSON reports.
5. Clarify and reconcile technical documentation that names obsolete “Spring JPA” plans or “pgvector” without schema use.
