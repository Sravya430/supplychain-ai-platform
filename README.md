
# SupplyChain AI | Frontend

**An intelligent dashboard for modern supply chain operations.**

A React-based interface for monitoring inventory, tracking shipments, identifying operational issues, and accessing AI-powered supply chain insights.

<p align="center">
  <strong>Built with React · Vite · JavaScript · CSS</strong>
</p>

---

<p align="center">
  <img
    src="public/dashboard-preview.png"
    alt="SupplyChain AI Dashboard"
    width="100%"
  />
</p>

## Features

| Module | Description |
|---|---|
| **Overview** | Key supply chain performance indicators |
| **Inventory** | Inventory visibility and stock monitoring |
| **Shipments** | Shipment progress and delivery status |
| **Alerts** | Operational exceptions and warnings |
| **AI Assistant** | Interface for intelligent supply chain queries |
| **Analytics** | Planned performance visualizations |

## Tech Stack

<p>
  <img src="https://img.shields.io/badge/React-20232A?style=flat&logo=react&logoColor=61DAFB" />
  <img src="https://img.shields.io/badge/Vite-646CFF?style=flat&logo=vite&logoColor=white" />
  <img src="https://img.shields.io/badge/JavaScript-F7DF1E?style=flat&logo=javascript&logoColor=black" />
  <img src="https://img.shields.io/badge/CSS3-1572B6?style=flat&logo=css3&logoColor=white" />
  <img src="https://img.shields.io/badge/Lucide_Icons-F56565?style=flat" />
  <img src="https://img.shields.io/badge/ESLint-4B32C3?style=flat&logo=eslint&logoColor=white" />
</p>

## Getting Started

### Prerequisites

- Node.js
- npm
- Git

### Installation

Clone the repository:

```bash
git clone https://github.com/Sravya430/supplychain-ai-platform.git
```

Navigate to the frontend:

```bash
cd supplychain-ai-platform/frontend
```

Install dependencies:

```bash
npm install
```

Start the development server:

```bash
npm run dev
```

Open **http://localhost:5173** in your browser.

## Project Structure

```text
frontend/
├── public/
├── src/
│   ├── assets/
│   ├── components/
│   │   ├── Navbar.jsx
│   │   ├── Sidebar.jsx
│   │   └── StatCard.jsx
│   ├── pages/
│   │   └── Dashboard.jsx
│   ├── App.jsx
│   ├── App.css
│   ├── index.css
│   └── main.jsx
├── eslint.config.js
├── package.json
└── vite.config.js
```

## Available Scripts

| Command | Description |
|---|---|
| `npm run dev` | Start development server |
| `npm run build` | Create production build |
| `npm run preview` | Preview production build |
| `npm run lint` | Run ESLint |

## Implementation Status

- [x] React + Vite setup
- [x] Dashboard layout
- [x] Sidebar and navigation
- [x] Reusable metric cards
- [x] Shipment overview UI
- [x] Operational alerts UI
- [ ] Inventory management interface
- [ ] Interactive analytics
- [ ] Backend API integration
- [ ] AI assistant integration

> **Note:** The current dashboard uses illustrative sample data. Dynamic data and backend integration are part of ongoing development.

## Platform Architecture

The frontend is part of a larger SupplyChain AI platform planned around:

| Layer | Technology |
|---|---|
| Frontend | React |
| Backend | Java Spring Boot |
| AI Service | Python FastAPI |
| Database | PostgreSQL + pgvector |
| Infrastructure | Docker |

## Development Guidelines

- Build reusable React components.
- Keep page-level components separate from shared components.
- Maintain consistent styling and naming conventions.
- Run ESLint before committing changes.
- Avoid hardcoding production data into UI components.

---

**Developed as part of the SupplyChain AI project.**

[View Repository](https://github.com/Sravya430/supplychain-ai-platform)
