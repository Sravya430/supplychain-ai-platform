# Phase J — Architecture and Authorization Decisions

**Status:** Approved architecture implemented; independent Mac QA remains open
**Updated:** 2026-12-19
**Baseline:** `6871b1f77a06f7d74927177493a08a19bc980876`
**Latest verification:** `3460a511d960ea99996509a2e9e199656c6749ea` plus uncommitted startup-guard hardening

## Authentication architecture

Use OIDC authorization code with PKCE, Spring Security OAuth2 Client, BFF, and opaque server-side servlet sessions. Keycloak 26.8.3 is the local development provider; issuer and client settings are environment-driven for another OIDC provider. No browser bearer tokens, custom JWT issuer, Nitisara password storage, or default application user are used.

Nitisara maps immutable `(issuer, subject)` to a local enabled user and local roles. Local roles are read from PostgreSQL on every authenticated request, so changes and disablement apply to the next request. No mutable email identity or request-supplied role/actor is trusted. No automatic first ADMIN exists; an operator maps a previously verified IdP subject with `backend/src/main/resources/db/bootstrap-admin.sql`. ADMIN can subsequently manage mappings through `/api/admin/users/**`; these actions are audited.

## Endpoint-to-role matrix

| Endpoint | Read access | Mutations |
|---|---|---|
| `GET /api/health`, `GET /api/auth/config`, `GET /api/auth/csrf` | Public minimal liveness/config/CSRF bootstrap | None |
| OIDC authorization and callback routes | Public protocol endpoints | Authorization code only; PKCE S256 |
| `/api/auth/session`, `/api/health/database`, `/api/status` | All authenticated roles | None |
| `/api/inventory/**` operational reads, assessments, stock, forecast | ADMIN, INVENTORY_MANAGER, OPERATIONS_MANAGER, VIEWER | Per route below |
| Inventory/product/warehouse create/update/delete | All roles read | ADMIN, INVENTORY_MANAGER; direct on-hand edits rejected; items with movement history cannot be deleted |
| `POST /api/inventory/{id}/adjustments`, replenishment policy writes | All roles read | ADMIN, INVENTORY_MANAGER |
| Allocation/release, PO, receipt/cancellation | All roles read | ADMIN, OPERATIONS_MANAGER |
| Assessment review | All roles read | ADMIN, OPERATIONS_MANAGER |
| Supplier and shipment create/update/delete | All roles read | ADMIN, OPERATIONS_MANAGER |
| `/api/forecast/**`, `/api/ai/**` | All authenticated roles | None; browser goes through Spring BFF |
| `/api/admin/users/**` | ADMIN | ADMIN only |
| Every unmatched `/api/**` route | Deny | Deny |

The frontend hides actions using the same role capabilities, but Spring Security remains authoritative. Missing/unknown roles and disabled mappings fail closed. Unauthenticated requests receive JSON 401, unauthorized roles JSON 403. DEMO and LIVE both require app authentication; the DEMO business records themselves remain browser-local simulated records.

## Session, CSRF, CORS, and deployment

- Session cookie: server-side servlet session, HttpOnly, SameSite=Lax, 30-minute idle timeout, session ID rotation at login, invalidation on logout. OAuth tokens are not exposed to React.
- CSRF stays enabled for unsafe methods. Backend issues an XSRF cookie and requires `X-XSRF-TOKEN`; local HTTP sets only the CSRF cookie non-Secure. OIDC is mandatory outside the single `test` profile. Only the single `local` profile permits insecure cookies; all other profile sets, including no active profile, require Secure session/CSRF cookies. Production must use HTTPS.
- Backend CORS is credentialed, exact-origin allowlisted, and limited to required methods/headers. FastAPI disables browser CORS; the React app uses the authenticated backend proxy.
- Provider discovery and client credentials come from `OIDC_ISSUER_URI`, `OIDC_CLIENT_ID`, and `OIDC_CLIENT_SECRET`. No secrets are in source, frontend environment, or Compose.
- Session storage is the backend servlet container's server-side session store. A deployment with multiple backend instances must configure a shared session store or sticky sessions before horizontal scaling.

## Local Keycloak configuration evidence

A separate `dev/keycloak/compose.yml` runs Keycloak 26.8.3 in disposable development mode, bound only to `127.0.0.1:8180`, without a volume and without touching root Compose or either Nitisara PostgreSQL volume. Bootstrap credentials are in ignored `dev/keycloak/.env`. Local realm `nitisara-dev` and confidential client `nitisara-bff` were provisioned. Verified settings: authorization code enabled, direct grants disabled, exact callback `http://localhost:8081/login/oauth2/code/keycloak`, post-logout redirect `http://localhost:5173/`, PKCE method `S256`, and a client secret exists. No realm user or Nitisara ADMIN was silently created. Setup and replacement-provider steps are in `dev/keycloak/README.md`.

## Additive database and stock auditability design

V1–V3 remain unchanged. V4 adds issuer/subject application mappings, roles, security audit, and operational audit. V5 introduces inventory movement rows and migration baselines. V6 retains receipts on cancellation and allows explicit receipt-reversal movements. Movements record inventory, old/new quantities, delta, type, reason, authenticated actor, timestamp, and optional business reference. Pre-existing stock is baselined with null actor because the historical actor is unknown. Quantity changes go through adjustment/receipt/cancellation code under row locks and transactions; direct PUT quantity edits are rejected. Cancellation is rejected if it would make stock negative or violate active allocations.

## Runtime compatibility

The repository uses Spring Boot `4.2.1-SNAPSHOT`, Java release 17, and local JDK 21.0.13.1. The Boot 4 OAuth2 client starter used is `spring-boot-starter-security-oauth2-client`; the old starter coordinate is deprecated for Boot 4. The snapshot dependency baseline is a release-management risk and should be stabilized separately.

## Remaining verification

Local Keycloak realm/client settings including the PKCE S256 attribute are established. On 2026-12-19, public OIDC discovery for `nitisara-dev` succeeded and an authorization request for `nitisara-bff` returned a redirect. Mocked OIDC tests cover roles, CSRF, 401/403, disabled users, and actor attribution. Full interactive browser login, provider logout, token exchange, and a real application session remain unverified; an IdP user and operator-verified ADMIN mapping still need to be provisioned during QA. Phase J is not complete until the Mac QA agent independently verifies the implementation.

## Protected-database incident

A temporary Spring Boot OIDC smoke-test invocation failed to isolate its test datasource and Flyway policy; it used normal backend configuration and applied V4–V6 to the existing `nitisara_db`. This was unintended and violated the protected-database instruction. Read-only checks found zero inventory rows, zero movement rows, and zero mapped users, so the V5 baseline insert wrote no rows; the new tables and V6 receipt columns remain in the database. The process was stopped and no rollback was run. User direction is required before any schema rollback or further OIDC runtime test against a database.
