# Nitisara Security Acceptance Plan

This plan is for design review only. It does not authorize unauthenticated penetration testing or access to external systems.

## Security blockers

### SEC-AUTH-01: Missing authentication

- **Status:** Deployment blocker.
- **Implementation evidence:** no security dependency/configuration or principal context found.
- **Acceptance:** every protected endpoint rejects unauthenticated requests except explicitly documented health/readiness endpoints.

### SEC-AUTH-02: Missing authorization

- **Status:** Deployment blocker.
- **Acceptance:** role permissions cover inventory, procurement, shipment, supplier, assessment, forecast and admin operations.
- **Test categories:** direct write endpoint, cross-user/cross-tenant mutation, delete of referenced object, review decision, policy update.

## Input validation

| ID | Scenario | Expected result |
|---|---|---|
| SEC-IN-01 | Missing JSON body | 400, no mutation |
| SEC-IN-02 | Wrong primitive types | 400, no mutation |
| SEC-IN-03 | Negative/zero quantities | 400 for quantities that require positive values |
| SEC-IN-04 | Very long strings | reject or enforce maximum length |
| SEC-IN-05 | Invalid enums | reject |
| SEC-IN-06 | Duplicate unique keys | 409 |
| SEC-IN-07 | Unexpected fields | policy chosen: reject or ignore consistently, never persist unknown fields |

## SQL injection

SQL text reviewed uses parameter binding. Security acceptance should verify:

- supplier/search-like values cannot alter SQL;
- tracking/SKU/product names cannot alter queries;
- malformed quote and comment characters are rejected or treated as data;
- no dynamic SQL uses concatenated user values.

Automated positive/negative tests may use reserved quote characters, but only in a dedicated test database.

## CORS

| ID | Scenario | Expected |
|---|---|---|
| SEC-CORS-01 | Approved frontend origin | Allowed |
| SEC-CORS-02 | Other origin | Rejected or browser preflight denied |
| SEC-CORS-03 | Wildcard origin | Not acceptable for credentialed deployment |
| SEC-CORS-04 | AI service origin | Only frontend/backend allowlisted origins |

## Error leakage

- Do not expose SQL text, stack traces, JDBC URLs, passwords, filesystem paths or internal hostnames.
- AI proxy may expose only a safe normalized upstream detail.
- Health endpoints must not disclose credentials or private infrastructure topology.
- Logs should exclude passwords and tokens.

## Secret handling

- No real secrets should be committed.
- `.env` and runtime secret files remain ignored.
- `.env.example` is placeholders only.
- CI/CD/Compose must receive secrets through an approved secret mechanism.
- Model artifacts must not contain credentials or customer data.

## Data exposure

- Public API is not approved to expose supplier, procurement or customer demand records until authentication exists.
- Forecast responses must preserve `SIMULATED`/`ACTUAL` provenance.
- ACTUAL data must not be substituted for missing simulated or actual history.
- Database health must not expose role names or password details.

## Rate limiting

No rate limiter is visible. Before production:

- login/authentication endpoints;
- write endpoints;
- forecast requests;
- repeated health/readiness checks;
- expensive inventory assessment list calls.

The exact limits depend on deployment, so they are recommendations rather than invented requirements.

## Sessions

No session implementation was found. Session acceptance is not applicable until authentication is added. When added, test cookie flags, expiry, logout, CSRF, concurrent sessions, replay and role changes.

## Security test execution boundary

Do not run unauthorized write attempts against external systems or shared databases. Use a dedicated test environment or only static/automated unit checks.

