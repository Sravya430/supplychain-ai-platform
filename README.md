# SupplyChain AI

SupplyChain AI is a React dashboard with a Spring Boot API and an independent
FastAPI demand-forecasting service.

## Run without PostgreSQL

The frontend defaults to **DEMO** mode. Its simulated inventory, shipments,
and supplier records are persisted in the browser's localStorage; CRUD changes
are shared across the dashboard, management pages, and analytics.

```bash
cd frontend
npm install
npm run dev
```

The frontend uses `frontend/.env.example` as its configuration reference.
Set `VITE_DATA_MODE=LIVE` only when the Spring Boot API is available. Live API
errors are shown to the user and are not replaced with simulated records.

The AI service can run independently from PostgreSQL:

```bash
cd ai-service
python -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
uvicorn app.main:app --reload
```

Copy `ai-service/.env.example` to `.env` only when configuring optional
database-backed data endpoints. The forecasting endpoint uses simulated input
data and does not require `DATABASE_URL`.

## Project services

| Service | Directory | Default port | Database required |
|---|---|---:|---|
| React + Vite frontend | `frontend/` | 5173 | No in DEMO mode |
| Spring Boot API | `backend/` | 8081 | Yes |
| FastAPI AI service | `ai-service/` | 8000 | No for health and forecasting |

The Spring Boot API uses PostgreSQL. Database configuration and deferred
database setup are documented in [backend/README.md](./backend/README.md).

## Validation

Run frontend checks from `frontend/`:

```bash
npm run lint
npm test
npm run build
```

Demand forecasts and demo records are simulated. They are demonstration
outputs, not measured business data or evidence of real-world model accuracy.
