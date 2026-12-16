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

The Settings page shows the active data source and can restore the original
demo inventory, shipment, and supplier records.

## Checks

```bash
npm run lint
npm test
npm run build
```
