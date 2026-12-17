# Nitisara Security and DevOps Audit

## Security findings

### P0 authentication and authorization

No Spring Security dependency or security configuration exists. All REST endpoints are unauthenticated. This is the primary deployment blocker.

### P1 CORS

CORS is restricted to `${app.cors.allowed-origin:http://localhost:5173}` in controllers, and FastAPI restricts origins to frontend/backend settings. This is safer than wildcard origins, but there is no environment-specific origin allowlist governance or credentials model.

### P1 secrets

No real secret was found in source or the Git commit scan. Environment placeholders and ignored `.env` files are used. The root `.env` is absent. Database password is provided through environment variables, as intended.

### P1 dependency vulnerability

No vulnerability evidence is available. `pip check` and `npm ls` pass, but no lock/update policy or automated dependency/SBOM/SCA scan was found. Python requirements are unbounded in [requirements.txt](/Users/sravyavarada/supplychain-ai-platform/ai-service/requirements.txt); Maven uses a Spring Boot snapshot in [pom.xml](/Users/sravyavarada/supplychain-ai-platform/backend/pom.xml:1).

### P1 artifact supply chain

The model pickle is loaded with `joblib`; this requires an explicitly trusted artifact source. There is no signature, checksum, registry, model-run manifest, or release gate. Runtime versions are checked, but the artifact can still be absent or replaced by an authorized file owner.

### P1 SQL injection

No SQL injection path was identified in reviewed SQL: `JdbcTemplate` and pg8000 parameter placeholders are used.

### P1 input validation

Core backend records validate required fields and ranges. There is no centralized body-size limit or maximum string/rate policy beyond field constraints. Email and phone formats are weak or absent.

### P2 logging and observability

No structured request logging, trace IDs, audit logs, metrics beyond Actuator, or log redaction policy were found.

## Docker and DevOps

Only [docker-compose.yaml](/Users/sravyavarada/supplychain-ai-platform/docker-compose.yaml) is present. It defines PostgreSQL services, but no backend, frontend, or AI Dockerfiles. There is no all-service Compose startup. The legacy `postgres` service uses an external volume named `nitisara_postgres_data`; the isolated dev service uses a separate volume.

No GitHub Actions workflow or CI configuration was found. Existing tests run locally but are not proven to run on every change. No deployment manifest or production secrets mechanism was found.

## Security remediation priority

1. Add Spring Security/JWT or session authentication plus role/permission checks for every write and data endpoint.
2. Add CSRF protection or a secure same-origin API design based on deployment mode.
3. Add rate limiting, request size limits, audit logging, and structured correlation IDs.
4. Pin Python packages and choose stable Spring Boot releases instead of SNAPSHOT.
5. Generate SBOM/dependency reports and run SCA in CI.
6. Add signed/checksummed model artifacts and immutable model registry metadata.
7. Add application health, readiness, liveness, startup, and graceful shutdown checks.
8. Separate build and runtime environments and stop storing runtime credentials in Compose environment interpolation.

