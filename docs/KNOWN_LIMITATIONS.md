# Known Limitations

1. **AI Model Artifact Absent (`ai-service/artifacts/demand_forecast.joblib`):**
   - Intentionally excluded from Git and absent on the development Windows machine (where Windows Application Control previously blocked a scikit-learn DLL during training).
   - Forecast endpoints honestly return HTTP `503` rather than fabricating predictions.
2. **No Verified `ACTUAL` Demand History:**
   - The `demand_history` table has zero source-verified `ACTUAL` rows, and the current training pipeline uses deterministic simulated data only. `GET /api/forecast/demand?source=actual` always fails closed (`503`).
3. **Interactive Browser OIDC Login/Logout Unverified:**
   - Keycloak `26.8.3` discovery and PKCE `S256` authorization redirects were verified in Phase J, and mocked OIDC authorization tests cover RBAC/CSRF/disablement. Full interactive browser login/logout requires an operator-created Keycloak user and running `backend/src/main/resources/db/bootstrap-admin.sql`.
4. **Unimplemented Surface Areas:**
   - **Notifications** (bell icon disabled honestly in `Navbar.jsx`).
   - **AI Assistant** (hidden from sidebar navigation).
   - **System-status writer** (`/api/status` reads `system_status`, which has no automated writer).
5. **Single-Instance Servlet Session Store:**
   - Server-side sessions are stored in JVM memory by default. Horizontal scaling requires a shared store (e.g., Spring Session Redis/JDBC) or sticky sessions.
6. **AI `pytest` Dev Dependency Missing Locally:**
   - `ai-service/.venv` does not have `pytest` installed; core readiness and security tests run via standard-library `unittest` (11/11 passing), and the full `pytest` suite runs in GitHub Actions CI.
7. **Rate Limiting:**
   - Application-level rate limiting is not implemented; place a reverse proxy / API gateway in front of Nitisara for public deployments.
8. **Historical Unintended Migrations on `nitisara_db`:**
   - Disclosed in `docs/secondary-audit/phase-J-postgres-validation-report.md`: Flyway V4–V6 were previously applied to the empty `nitisara_db`. All V1–V6 migrations succeeded and remain intact.
