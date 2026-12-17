# Frontend

React and Vite supply-chain dashboard. By default, the UI runs in **DEMO**
mode and persists simulated records in browser localStorage, so PostgreSQL and
the Spring Boot service are not needed to explore CRUD, dashboard metrics, or
analytics.

## Start

```bash
npm install
npm run dev
```

Copy `.env.example` to `.env.local` to customize service URLs or data mode.
Use `VITE_DATA_MODE=LIVE` to call the Spring Boot APIs. Live mode does not fall
back to demo records when a request fails. The AI forecast service is
configured separately with `VITE_AI_API_BASE_URL`.

The Inventory page demonstrates warehouse-level accounting, replenishment
policies, allocations, simulated purchase orders and receipts, and human review
decisions. DEMO mode labels all sample information and never uses simulated
forecast output as actual-demand evidence. Settings shows service, database,
artifact and forecast readiness independently and can restore the original
browser-local demo data, including policies, allocations, orders, receipts and
reviews.

The frontend defaults to the FastAPI origin `http://localhost:8001`, matching
the AI service and Spring Boot defaults. Set `VITE_AI_API_BASE_URL` in
`.env.local` when intentionally running AI elsewhere. Service health and
forecast readiness are separate: an online AI service can report forecasts
unavailable when the model artifact or eligible data is missing.

## Checks

```bash
npm run lint
npm test
npm run build
```
