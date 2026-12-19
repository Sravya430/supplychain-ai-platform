# Phase J — Implementation Report

**Status:** Core implementation and local validation complete; not Phase J complete until independent Mac QA
**Updated:** 2026-12-19
**Baseline:** `6871b1f77a06f7d74927177493a08a19bc980876`

## Implemented

- Spring Boot 4-compatible Spring Security and OAuth2 Client dependencies. OIDC configuration is environment-driven; backend is fail-closed when authentication is disabled or incomplete. OAuth authorization code uses PKCE S256; servlet session rotation, logout invalidation, 30-minute idle timeout, HttpOnly/SameSite session cookie, CSRF, exact-origin CORS, JSON 401/403, and deny-by-default routes are configured.
- Keycloak 26.8.3 dev service is separate, loopback-only at 8180, disposable, without a volume, default credentials, root Compose edits, or use of the existing PostgreSQL service. Realm `nitisara-dev` and confidential client `nitisara-bff` were provisioned with exact callback/logout redirect and PKCE S256. No realm/application user was created automatically.
- Local user mappings use OIDC issuer + immutable subject, local roles, enablement, and append-only audit records. User/role changes are ADMIN-only and authorization is reloaded from PostgreSQL each request. A one-time manual bootstrap SQL is provided; it was not executed.
- Implemented approved ADMIN, INVENTORY_MANAGER, OPERATIONS_MANAGER, and VIEWER endpoint policy. Frontend now has login/session/expired/error gates, logout, role-aware navigation/actions, ADMIN user-mapping UI, and backend-only forecast requests. Backend authorization is authoritative.
- Spring proxies DEMO and LIVE forecasts to FastAPI. DEMO remains explicitly SIMULATED. LIVE continues to request only actual data and fails closed. FastAPI browser CORS is disabled. No model, artifact, training pipeline, or inference logic was modified or loaded.
- Additive Flyway V4–V6 add identity/role/audit tables, physical stock movement accounting and baselines, and retained/cancellable receipts. All stock mutations use the authenticated principal. Direct on-hand PUT edits are rejected; movements prevent deletion of history-bearing inventory. Receipt cancellation reverses stock transactionally, records the actor/reason, and rejects negative/allocated-stock results.
- Added persistent PostgreSQL test overrides in `application-test.properties`; ordinary tests remain H2. Phase H/I reports were preserved. Root, backend, AI and Keycloak setup docs were updated where the previous direct FastAPI/demo/no-auth instructions became inaccurate.

## Environment and safe resource handling

Windows 11 x64, Java `21.0.13.1`, Maven Wrapper `3.3.4` / Maven `3.10.3`, Node/npm, Python 3.12 service venv, Docker Desktop, Keycloak `26.8.3`, and PostgreSQL `16.16` (`pgvector/pgvector:pg16`). The Maven test invocation required approved access to the existing dependency cache. The PostgreSQL **test runs** used a separately named, loopback-published container with no volume and a temporary random password; those exact test containers were stopped and removed. **A later temporary OIDC smoke-test startup unexpectedly used the normal backend datasource, and Flyway applied V4–V6 to the existing `nitisara_db`. This violated the explicit instruction not to alter that database.** Read-only verification showed migration history V1–V6, zero inventory rows, zero movement rows, and zero application users. V5 inserted no baseline rows; the additive schema objects remain. The temporary backend on port 18082 was stopped, and the extra Keycloak callback used during the attempt was removed. No rollback was attempted because it would drop schema objects and could discard data written by a live process. The Keycloak development container remains on `127.0.0.1:8180`; bootstrap credentials remain in ignored `dev/keycloak/.env`.

## Latest verification (2026-12-19)

- Hardened the OIDC startup guard: OIDC must be enabled unless the only active profile is `test`; insecure cookies are allowed only when the only active profile is `local`; every other profile set requires Secure cookies. Added seven focused tests. Local development now documents `SPRING_PROFILES_ACTIVE=local`.
- Backend H2 suite: 38 tests passed, 0 failures/errors/skips, using a per-context random H2 database, H2 driver, Flyway disabled, and test schema initialization enabled. A first attempt with one fixed in-memory database name caused schema collisions across contexts; the corrected isolated run passed.
- Backend PostgreSQL suite: 38 tests passed, 0 failures/errors/skips on the cached PostgreSQL 16.16 image, with Flyway enabled and SQL initialization disabled. V1–V6 succeeded on a newly created disposable database. Its isolated network and volume-free container were removed after the run.
- The existing `nitisara_db` was queried read-only before and after the PostgreSQL suite. Migrations V1–V6 remain successful; inventory, movement, and app-user counts remain zero. No backend was started against this database and no persistent database write occurred during this verification.
- Local Keycloak was started after confirming it had no mounted volume, used a network separate from PostgreSQL, and published only on `127.0.0.1:8180`. Public discovery for `nitisara-dev` succeeded and a request for `nitisara-bff` returned an authorization redirect. No user or Nitisara mapping was created. Interactive login, callback, and logout remain unverified.
- Frontend `npm test` passed all 18 tests; `npm run lint` and `npm run build` passed on 2026-12-19.
- The AI service venv still has no `pytest`; the full AI suite was not run, and no package was installed. No model artifact was opened, copied, or loaded.

## Verification results (2026-12-18)

- Backend H2 suite: `.\mvnw.cmd -B test` — **31 tests, 0 failures, 0 errors, 0 skipped**.
- PostgreSQL 16.16 suite: same command with transient `TEST_DB_URL`, `TEST_DB_USERNAME`, `TEST_DB_PASSWORD`, `TEST_DB_DRIVER=org.postgresql.Driver`, `TEST_FLYWAY_ENABLED=true`, `TEST_SQL_INIT_MODE=never` — **31 tests, 0 failures, 0 errors, 0 skipped**. Flyway validated/applied V1–V6 against a fresh disposable database. Coverage includes authorization, CSRF, disabled-user rejection, actor attribution, stock/accounting/receipt rollback, receipt cancellation/replay rejection, over-receipt, and concurrent product/warehouse uniqueness.
- Frontend: `npm test` — **18 passing**; `npm run lint` — pass; `npm run build` — pass.
- AI service trusted venv: targeted `test_forecast_readiness.py` — **8 passing** (artifact validation mocks, seven-day simulated origin/identity, actual history validation and no-fallback). Added browser-boundary test — **1 passing**, FastAPI preflight gives no allow-origin for `http://localhost:5173`. No artifact was opened or loaded.
- Full AI test discovery could not run: the service venv has no `pytest` module and the test folder includes pytest-dependent modules. No package was installed. No training or model artifact loading was attempted.
- Keycloak admin API confirmed the realm issuer, client enabled/confidential, standard flow enabled, direct grants disabled, exact callback, and client secret provisioning. Client attribute `pkce.code.challenge.method=S256` is present. Interactive browser login/logout, a real application session, and actual authorization redirect were not verified. The BFF endpoint on port 8081 was not restarted. The attempted isolated OIDC smoke-test startup caused the database migration incident described above; do not retry without explicit datasource and Flyway overrides.

## Reproduction

1. Follow `dev/keycloak/README.md` to start the separate local IdP, create a realm user, configure the client, and supply the generated client secret only to the backend process.
2. Verify the IdP user's issuer and immutable subject. Use the documented `backend/src/main/resources/db/bootstrap-admin.sql` only for the intended first operator. No automatic admin is present.
3. Start PostgreSQL/Flyway, backend with `OIDC_ENABLED=true`, issuer/client environment settings and `SESSION_COOKIE_SECURE=false` for local HTTP only, then frontend. Do not set OIDC secrets in Vite variables.
4. To rerun PostgreSQL tests, use an empty disposable PostgreSQL database and the `TEST_DB_*`, `TEST_FLYWAY_ENABLED`, and `TEST_SQL_INIT_MODE` process environment overrides documented in the backend README. Never aim tests at an existing user database.

## Remaining limitations and handoff

- No real IdP-backed login/session/logout was exercised, and there is no mapped application user until an operator follows the verified bootstrap procedure. Local frontend authentication will remain gated unless backend OIDC variables and the database mapping are configured.
- The default Spring session store is server-side but local container memory. Production multi-instance deployment needs shared sessions or sticky routing, managed secret storage, TLS termination that sanitizes forwarded headers, and independent security review.
- LIVE forecast readiness remains unavailable: the AI database has zero valid source-verified ACTUAL history; the approved model pipeline is simulated-only. The DEMO model artifact remains ignored and untouched.
- Full AI suite needs the already-approved pytest dependency in a trusted environment. No security policy was changed to bypass the earlier Windows ML DLL restriction.
- No commit or push was made. Phase J remains open pending user direction on the unintended schema migrations and independent Mac QA of browser OIDC/PKCE/session/cookies/logout/CSRF, role policy, PostgreSQL tests, and DEMO/LIVE separation.
