# AI Service

FastAPI service for demand forecasting and data exploration.

## Run

```bash
python -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
uvicorn app.main:app --reload
```

Copy `.env.example` to `.env` to configure the optional database connection.
The root health endpoint and seven-day forecast do not require PostgreSQL or
`DATABASE_URL`. Database-backed `/api/data/*` and `/api/health/database`
endpoints return service-unavailable responses when the URL is not configured.

The forecast uses simulated demand history and a locally stored model
artifact. It is for demonstration only and does not establish real-world
forecast accuracy.
