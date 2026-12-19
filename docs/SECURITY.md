# Security Architecture & Assessment

## Authentication
- **Protocol:** OIDC Authorization Code Flow with PKCE (`S256`) using Spring Security OAuth2 Client (`spring-boot-starter-security-oauth2-client`).
- **Session model:** Backend-for-Frontend (BFF) with opaque server-side servlet sessions (`HttpOnly`, `SameSite=Lax`, 30-minute idle timeout, session ID rotation on login, invalidation on logout). OAuth tokens are never exposed to browser JavaScript.
- **Identity mapping:** Immutable `(oidc_issuer, oidc_subject)` mapped to `app_users`. No password storage, no JWT minting, and no automatic default admin account. First admin is provisioned manually with `backend/src/main/resources/db/bootstrap-admin.sql`.

## Startup Security Guard (`OidcSettingsGuard`)
Enforced at Spring Boot startup (verified by 7 unit tests in `OidcSettingsGuardTest`):
- **Single `test` profile only:** OIDC and Secure cookies may be disabled for automated unit/integration tests.
- **Single `local` profile only:** OIDC is mandatory; insecure HTTP cookies are permitted for local development only.
- **All other profile sets (including no active profile, unrecognized profiles, or mixed `local` + deployment profiles):** OIDC **and** Secure cookies are strictly mandatory.

## Authorization Matrix

| Route | Public | `VIEWER` | `INVENTORY_MANAGER` | `OPERATIONS_MANAGER` | `ADMIN` |
|---|:---:|:---:|:---:|:---:|:---:|
| `GET /api/health`, `/api/auth/config`, `/api/auth/csrf` | Yes | Yes | Yes | Yes | Yes |
| `GET /api/auth/session`, `/api/health/database`, `/api/status` | No | Yes | Yes | Yes | Yes |
| `GET /api/inventory/**`, `/api/suppliers/**`, `/api/shipments/**`, `/api/forecast/**`, `/api/ai/**` | No | Yes | Yes | Yes | Yes |
| `POST/PUT/DELETE /api/inventory`, `/api/inventory/*` | No | No | Yes | No | Yes |
| `POST /api/inventory/*/adjustments`, `PUT /api/inventory/*/policy` | No | No | Yes | No | Yes |
| `POST/DELETE /api/inventory/*/allocations/**` | No | No | No | Yes | Yes |
| `POST /api/inventory/purchase-orders/**`, `DELETE .../receipts/*` | No | No | No | Yes | Yes |
| `POST /api/inventory/*/assessment/review` | No | No | No | Yes | Yes |
| `POST/PUT/DELETE /api/suppliers/**`, `/api/shipments/**` | No | No | No | Yes | Yes |
| `/api/admin/users/**` | No | No | No | No | Yes |
| All other routes | Deny | Deny | Deny | Deny | Deny |

Roles and `enabled` status are reloaded from PostgreSQL on every request (`RefreshAppAuthoritiesFilter`).

## Hardened Controls
- **CSRF:** `CookieCsrfTokenRepository` + `X-XSRF-TOKEN` required on unsafe HTTP methods; logout always fetches a fresh CSRF token.
- **CORS:** Exact-origin allowlist with credentials on Spring Boot; **disabled** on FastAPI (`allow_origins=[]`).
- **HTTP Headers:** `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`, `Permissions-Policy: camera=(), microphone=(), geolocation=()`, and `Content-Security-Policy: default-src 'none'; frame-ancestors 'none'` on API responses. Nginx applies hardened headers to the frontend container.
- **SQL Injection:** Parameterized `JdbcTemplate` and `pg8000` queries throughout; no string concatenation of user input in SQL.
- **Error Sanitization:** `GlobalExceptionHandler` masks stack traces, SQL, and internal errors. `InventoryAssessmentController` and FastAPI `/api/data/*` never return raw exception strings or upstream error bodies.
- **Secrets:** No secrets committed to tracked Git files (verified via regex scan; `gitleaks` configured in CI). `.env` files remain ignored.

## Known Security Gaps & Recommendations
1. **Interactive browser OIDC E2E test:** Discovery and authorization redirect were verified against local Keycloak in Phase J, but interactive login/callback/logout with a real mapped user awaits operator provisioning.
2. **Session store:** Default servlet session store is in-memory; horizontally scaled deployments require Redis/Spring Session JDBC or sticky routing.
3. **Rate limiting:** Add gateway/reverse-proxy rate limiting (e.g., Nginx/API gateway) before public internet exposure.
4. **Forwarded headers:** `server.forward-headers-strategy=framework` is enabled for reverse-proxy TLS termination; ensure the proxy strips untrusted client `X-Forwarded-*` headers.
5. **Model artifact supply chain:** `joblib` uses pickle; only load artifacts produced by the trusted pipeline and verify SHA-256 checksums via `/api/health/readiness`.
