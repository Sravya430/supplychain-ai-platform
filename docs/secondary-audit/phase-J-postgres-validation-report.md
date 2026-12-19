# Phase J — PostgreSQL Validation Report

**Status:** Flyway V1–V6 and 38-test backend suite pass on isolated PostgreSQL 16.16
**Updated:** 2026-12-19
**Environment:** Windows 11 x64; Java `21.0.13.1`; Maven Wrapper `3.3.4` / Maven `3.10.3`; Docker Desktop; local cached `pgvector/pgvector:pg16` image (`16.16`).

## Protected resources

The **test run** used a fresh uniquely named PostgreSQL container publishing only `127.0.0.1:55432`, with no mounted volume and a temporary random password; that exact container was stopped and removed. No production/application `.env` or DB credential was used by the test run.

**Database change disclosure:** A subsequent temporary OIDC smoke-test startup mistakenly used the normal Spring Boot datasource configuration instead of the intended isolated H2 test profile. Flyway applied V4, V5, and V6 to the existing `nitisara_db` in `supplychain-postgres`, contrary to the protected-database instruction. Read-only inspection confirmed migration history V1–V6, zero inventory rows, zero inventory-movement rows, and zero mapped users at inspection time. The V5 baseline insert therefore wrote no rows, but the additive tables and columns remain in that database. The smoke-test process was stopped; no rollback was attempted. Do not launch another backend against this database until the user decides whether to retain or reverse those migrations.

## Persistent test configuration

`backend/src/test/resources/application-test.properties` supports environment overrides while preserving the default H2 configuration. For a dedicated empty PostgreSQL test database set:

```powershell
$env:TEST_DB_URL = 'jdbc:postgresql://127.0.0.1:55432/nitisara_test'
$env:TEST_DB_USERNAME = 'nitisara_test'
$env:TEST_DB_PASSWORD = $temporaryPassword
$env:TEST_DB_DRIVER = 'org.postgresql.Driver'
$env:TEST_FLYWAY_ENABLED = 'true'
$env:TEST_SQL_INIT_MODE = 'never'
.\mvnw.cmd -B test
```

Run from `backend`. The suite's H2 SQL initializer is disabled and Flyway applies schema migrations. Clear the six `TEST_*` variables after the test. Never point the override at a persistent application or production database. These steps and environment variable names are in `backend/README.md`.

## Executed results (2026-12-18)

- PostgreSQL reported version `16.16`.
- Flyway validated and applied V1, V2, V3, V4, V5, and V6 to a fresh database. V1–V3 were not changed.
- `.\mvnw.cmd -B test`: **30 tests, 0 failures, 0 errors, 0 skipped** against PostgreSQL. The full backend suite also passed against H2 with the same count.
- Integration coverage includes inventory/warehouse identity, a concurrent duplicate product/warehouse create race with one winner, stock adjustments/allocations, receipt idempotency and over-receipt rejection, rollback, receipt cancellation and duplicate cancellation rejection, role/CSRF/disabled-user checks, and authenticated actor/audit behavior.
- PostgreSQL test container was stopped and removed. Existing PostgreSQL and Keycloak containers were not included in teardown.

## Latest validation (2026-12-19)

- Backend suite: **38 tests, 0 failures, 0 errors, 0 skipped** against PostgreSQL 16.16. The H2 suite also passed with the same count using a separate random in-memory database per Spring context.
- Flyway applied V1–V6 successfully to the fresh disposable test database. The run used a uniquely named Docker network, no mounted volume, loopback-only port `55432`, and a temporary random password. Both container and network were removed after execution.
- The persistent `nitisara_db` was checked read-only after the test run: V1–V6 are still successful; inventory, movement, and application-user counts remain zero. It was not used as the test datasource.
- Initial H2 suite invocation with a fixed database name produced schema collisions; it was rerun with the repository's random-UUID URL pattern and passed. This did not affect PostgreSQL or the persistent database.

## Scope and limitations

These were application integration tests against PostgreSQL using in-process controller/MockMvc invocation; a separate authenticated HTTP server on the PostgreSQL test DB was not started in this run. OIDC provider discovery/client settings were verified against the local Keycloak realm, but a browser login, real callback/token exchange, provider logout, and mapped application session were not completed. See the implementation report for remaining Mac QA and operational limitations.
