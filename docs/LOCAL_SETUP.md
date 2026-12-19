# Windows Local Development Setup

## Prerequisites (Verified Environment)
- Windows 11 with PowerShell 5.1+
- Java 21 (Temurin `21.0.13.1` verified)
- Node.js 22/24 and npm (`v24.16.0` / npm `11.17.0` verified)
- Python 3.12 (`3.12.10` verified) with `ai-service/.venv`
- Docker Desktop (`29.10.1` / Compose `v5.8.1` verified)

## 1. PostgreSQL (Preserve Existing Database & Volume)
Confirm the existing database container is healthy (do **not** recreate or remove `nitisara_postgres_data`):

```powershell
docker ps --filter "name=supplychain-postgres"
```

If stopped, start it without removing volumes:

```powershell
docker start supplychain-postgres
```

## 2. Local Keycloak Identity Provider
```powershell
# Only once: copy dev/keycloak/.env.example to dev/keycloak/.env and set local bootstrap credentials
docker compose --env-file dev/keycloak/.env -f dev/keycloak/compose.yml up -d
```

See [dev/keycloak/README.md](../dev/keycloak/README.md) to configure realm `nitisara-dev`, confidential client `nitisara-bff` (PKCE S256), a test user, and the one-time operator bootstrap SQL (`backend/src/main/resources/db/bootstrap-admin.sql`).

## 3. Start Spring Boot Backend (Terminal 1)
Set OIDC and DB environment variables locally (never commit secrets), using the single `local` profile for local HTTP development:

```powershell
cd C:\Users\sravy\nitisara\backend
$env:SPRING_PROFILES_ACTIVE = "local"
$env:OIDC_ENABLED = "true"
$env:OIDC_ISSUER_URI = "http://localhost:8180/realms/nitisara-dev"
$env:OIDC_CLIENT_ID = "nitisara-bff"
$env:OIDC_CLIENT_SECRET = "<client-secret-from-keycloak>"
$env:SESSION_COOKIE_SECURE = "false"
.\mvnw.cmd spring-boot:run
```

Flyway validates and applies any pending migrations automatically on startup. Backend runs at `http://localhost:8081`.

## 4. Start FastAPI AI Service (Terminal 2)
```powershell
cd C:\Users\sravy\nitisara\ai-service
if (-not (Test-Path .env)) { Copy-Item .env.example .env }
.\.venv\Scripts\Activate.ps1
python -m app.main
```

Service binds loopback-only at `http://127.0.0.1:8001`. With `ai-service/artifacts/demand_forecast.joblib` absent, `/api/health/` returns `UP`, `/api/health/readiness` reports `modelArtifactAvailable: false`, and forecast endpoints honestly return HTTP `503`.

## 5. Start React Frontend (Terminal 3)
```powershell
cd C:\Users\sravy\nitisara\frontend
npm install
# Set VITE_DATA_MODE=LIVE in frontend/.env.local for PostgreSQL-backed operations (or DEMO for browser-local sample data)
npm run dev
```

Open `http://localhost:5173`. Both `DEMO` and `LIVE` modes require signing in through the Spring Boot BFF.
