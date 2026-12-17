# Nitisara Frontend Audit

## Overview

The frontend is coherent visually and uses React/Vite with in-memory navigation. It provides a demo-first experience and clearly separates DEMO from LIVE API providers.

## Screen-by-screen

| Screen | Purpose | Implementation | Dependencies | Assessment |
|---|---|---|---|---|
| Overview | Operational summary | Dashboard loads inventory, shipments, suppliers, and assessments | Spring or DEMO stores | Implemented; assessment values drive attention metrics |
| Inventory | Full inventory/accounting workflow | CRUD, stock, allocations, POs, receipts, policy, assessment/review | Spring or demo store | Deepest implemented workflow; UI is dense and component-heavy |
| Shipments | Shipment CRUD/status | Generic resource management | Spring or demo store | Implemented, but no event history or actual-delivery evidence |
| Suppliers | Supplier CRUD | Generic resource management | Spring or demo store | Implemented as master data, not performance intelligence |
| Analytics | Derived charts and aggregates | Inventory, shipment, supplier breakdowns | Spring or demo store | Implemented for current records only; no time series or denominators |
| Demand Forecast | Seven-day chart | Calls AI directly or through Spring | AI artifact and database/source policy | Implemented visualization; operationally unavailable in LIVE |
| AI Assistant | Assistant placeholder | Static “coming next” content | None | UI-only placeholder |
| Settings | Data source and health | Service readiness and demo reset | Spring/FastAPI health endpoints | Implemented and useful |

## Functional defects and UX findings

- The Navbar search input is nonfunctional. [Navbar.jsx](/Users/sravyavarada/supplychain-ai-platform/frontend/src/components/Navbar.jsx:8)
- Notifications are disabled and labeled unavailable. [Navbar.jsx](/Users/sravyavarada/supplychain-ai-platform/frontend/src/components/Navbar.jsx:13)
- The administrator/profile area is static and does not represent authenticated identity.
- No URL routing means browser back, deep links, and direct page refresh semantics are absent. [App.jsx](/Users/sravyavarada/supplychain-ai-platform/frontend/src/App.jsx:10)
- The AI Assistant remains a placeholder. [App.jsx](/Users/sravyavarada/supplychain-ai-platform/frontend/src/App.jsx:37)
- Inventory is a monolithic page with many workflows and can make isolated testing/refactoring difficult.
- DEMO behavior uses browser localStorage and is not a separate persisted production domain.
- Resource pages have loading, empty, error, and confirmation states through [ResourceManagement.jsx](/Users/sravyavarada/supplychain-ai-platform/frontend/src/components/management/ResourceManagement.jsx:1).
- API errors are surfaced, but the frontend has no retry/backoff, request cancellation, or centralized error boundary.
- Forecast and matching logic visibly distinguishes simulated forecasts. [forecastMatching.js](/Users/sravyavarada/supplychain-ai-platform/frontend/src/services/forecastMatching.js).

## Coherence assessment

The app communicates a coherent “operations cockpit” in DEMO mode. It is less coherent in LIVE mode because actual forecast availability is always blocked, assessment data can be incomplete, and supplier/shipment data are still static master records. The UI should therefore be marketed as an inventory/procurement/forecast-readiness prototype rather than an end-to-end intelligence system.

