# Deployment & Operations Guide

## Architecture & Images
Nitisara provides multi-stage Dockerfiles for all three application services:
- `backend/Dockerfile` (`eclipse-temurin:21-jdk-alpine` → `21-jre-alpine`, non-root `spring` user, port `8081`).
- `frontend/Dockerfile` (`node:22-alpine` → `nginx:1.27-alpine` with `frontend/nginx.conf`, port `80`).
- `ai-service/Dockerfile` (`python:3.12-slim`, pinned `requirements.txt`, non-root `appuser`, port `8001`, internal network only).

## Required Production Environment Variables
Never commit real credentials. Provide via a secret manager or protected runtime environment:
- **Database:** `DB_URL`, `DB_USERNAME`, `DB_PASSWORD`
- **OIDC:** `OIDC_ENABLED=true`, `OIDC_ISSUER_URI`, `OIDC_CLIENT_ID`, `OIDC_CLIENT_SECRET`
- **Security:** `SPRING_PROFILES_ACTIVE=production`, `SESSION_COOKIE_SECURE=true`, `CORS_ALLOWED_ORIGINS=https://<your-domain>`, `FRONTEND_BASE_URL=https://<your-domain>`
- **AI Service:** `AI_SERVICE_BASE_URL=http://ai-service:8001`, optional `AI_DATABASE_URL`, `APP_ENV=production`
- **Frontend build args:** `VITE_DATA_MODE=LIVE`, `VITE_API_BASE_URL=https://<your-api-domain>/api`

## Full-Stack Compose Profile (Opt-In)
The default `docker-compose.yaml` preserves the existing `postgres` service (`nitisara_postgres_data` external volume). To build and launch the application services alongside it:

```powershell
docker compose --profile full-stack up --build -d
```

> **Note for local HTTP Docker testing:** When Keycloak runs on the Windows host (`127.0.0.1:8180`), containers cannot reach it via `localhost:8180`. Configure the IdP hostname/issuer appropriately (e.g., `host.docker.internal:8180`) and ensure the backend `OIDC_ISSUER_URI` matches the token issuer claim.

## Health Checks & Monitoring
- **Backend liveness:** `GET /api/health` (public, minimal JSON).
- **Backend Actuator:** `GET /actuator/health` (details hidden via `show-details=never`).
- **Backend DB check:** `GET /api/health/database` (authenticated).
- **AI service:** `GET /api/health/` and `GET /api/health/readiness` (internal/proxied via `/api/ai/readiness`).
- **Frontend container:** `GET /healthz` (`200 ok`).

## Backup & Restore (PostgreSQL)

### Backup
```powershell
docker exec supplychain-postgres pg_dump -U nitisara_user -d nitisara_db -Fc > nitisara_backup.dump
```

### Restore into a fresh database
```powershell
Get-Content -Encoding Byte nitisara_backup.dump | docker exec -i <target-pg-container> pg_restore -U nitisara_user -d nitisara_db --clean --if-exists
```
Always test restores against a disposable PostgreSQL container before relying on backups.

## Rollback & Recovery
1. Keep previous Docker image tags immutable so application rollbacks are a tag revert.
2. Prefer forward-only additive Flyway migrations rather than destructive schema rollbacks.
3. Restore from a verified `pg_dump` snapshot only when data corruption requires point-in-time recovery.
4. No automatic production deployment is enabled in `.github/workflows/ci.yml`.
