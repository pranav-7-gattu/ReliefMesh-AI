# ReliefMesh AI

> **One emergency. Multiple intelligent agents. One coordinated response.**

ReliefMesh AI is a TypeScript emergency-response coordination platform built for the Prompt Wars competition. It combines a sequential six-agent coordination pipeline, risk-aware Dijkstra routing, a strict human-in-the-loop dispatch approval gate, an interactive SVG tactical map, and an explicit **simulated disaster environment** with before-versus-after operational analytics.

> [!NOTE]
> **Simulated Data Disclosure:** All disaster scenarios, weather telemetry, road conditions, vehicle positions, baseline projections, and AI agent decisions in ReliefMesh AI are generated inside an isolated simulated environment (`isSimulated: true`) for coordination evaluation and demonstration. No external real-world emergency dispatch or live weather feeds are connected.

---

## Problem Statement

During rapid-onset disasters (cyclones, earthquakes, flash floods), emergency operations centres face fragmented SOS reports, rapidly degrading road networks, competing claims over scarce rescue units and medical supplies, and overcrowded shelters. Ad-hoc manual triage risks either neglecting smaller/remote communities or routing responders into flooded and blocked corridors.

## Solution

ReliefMesh AI structures response coordination as a transparent, human-supervised multi-agent pipeline backed by relational state (PostgreSQL or local `node:sqlite`) and real-time Server-Sent Events (`/api/stream`):

- **Transparent Weighted Priority & Fairness:** Scores incidents across severity, affected population, vulnerable population, wait-time escalation, and resource fit—with an anti-starvation fairness boost for smaller or comms-degraded sectors.
- **Risk-Aware Routing:** Runs Dijkstra's algorithm over the sector road graph using condition multipliers, flood severity, and environmental risk while strictly excluding `blocked` corridors for ground units and supporting `boat` (flood-capable) and `drone` (aerial corridor) routing.
- **Human-in-the-Loop Safety Gate:** The six agents **never** auto-dispatch vehicles. They stage `pending_approval` proposals with route safety explanations; a human dispatcher must explicitly approve (with atomic live revalidation) or reject each proposal.
- **Measured Before-vs-After Impact:** Captures a baseline snapshot at scenario initialization and continuously computes live operational metrics from database records.

---

## Architecture

```mermaid
flowchart LR
    UI["Client SPA (React 19 + TS + Vite)\n8 Operational Pages & SVG Tactical Map"]
    API["Express + TypeScript REST API & SSE\n(/api/* & /api/stream)"]
    SIM["Simulation Tick Engine\n(Weather, Roads, Vehicle Motion, Clock)"]
    MESH["6-Agent Orchestration Pipeline\n(Priority -> Hazard -> Routing -> Dispatch -> Shelter -> Coordination)"]
    GATE["Human Approval Gate\n(Atomic Revalidation & Dispatch Creation)"]
    DB["PostgreSQL (DATABASE_URL) or SQLite (local fallback)"]

    UI <-->|"JSON REST + SSE"| API
    API --> SIM
    API --> MESH
    API --> GATE
    SIM <--> DB
    MESH -->|"Stages pending_approval proposals"| DB
    GATE -->|"Commits active dispatches"| DB
```

### Six-Agent Orchestration Pipeline

1. **Priority & Fairness Agent (`PriorityAgent`)** — Computes a `0–100` score using weights `0.32` severity, `0.20` population, `0.22` vulnerable population, `0.16` wait-time/fairness, and `0.10` resource fit.
2. **Weather & Hazard Agent (`HazardAgent`)** — Evaluates simulated sector weather (`wind_kph`, `rainfall_mm_hr`, `flood_depth_m`, `visibility_km`), updates sector hazard levels, and propagates flood/environmental risk to connected roads.
3. **Risk-Aware Routing Agent (`RoutingAgent`)** — Computes safest vs fastest alternative paths via Dijkstra, excluding `blocked` roads for ground vehicles, supporting `boat` and `drone` capabilities, and generating plain-language safety explanations.
4. **Resource & Dispatch Agent (`DispatchAgent`)** — Matches prioritized incidents with eligible available vehicles (checking fuel, capacity, category fit, and depot stock) while respecting prior human rejections.
5. **Shelter & Evacuation Agent (`ShelterAgent`)** — Monitors shelter occupancy, medical beds, water, and power reserves; flags near-capacity/full shelters; recommends low-occupancy alternatives and supply reallocations.
6. **Coordination & Conflict Resolution Agent (`CoordinationAgent`)** — Expires stale proposals (unavailable vehicle, full shelter, or newly blocked road), resolves competing vehicle/supply claims in favor of higher priority, and emits one consistent `ActionPlan` with `pending_approval` proposals.

---

## Features & Application Pages

1. **Command Centre:** Live KPIs computed from persisted records, active scenario & simulated clock, P1/road alerts, latest Action Plan, recent agent decisions, and event feed.
2. **Live Tactical Map:** Interactive SVG sector map with pan/zoom, 8 toggleable layers (`sectors`, `weather`, `roads`, `routes`, `vehicles`, `incidents`, `shelters`, `depots`), distinct vehicle symbols, safe vs risky vs blocked route overlays, and click/keyboard inspection panel.
3. **Incident Management:** Priority-ranked queue, expandable 5-factor score breakdown bars, filters, status updates, and SOS submission form.
4. **Fleet & Dispatch:** Human approval queue with confirmation modals (approve or reject with required reason), AI reasoning, route safety notes, fleet telemetry table, active dispatches, and manual dispatch override.
5. **Inventory & Shelters:** Depot stock tracking, supply allocation workflow, shelter capacity/medical/utility gauges, overcrowding/low-resource warnings, and alternative shelter recommendations.
6. **AI Agent Control Room:** Sequential 6-stage pipeline monitor, conflict-resolution inspector, Action Plan history, filterable decision log, and manual cycle trigger.
7. **Analytics & Impact:** Lightweight SVG comparison chart and 11-metric Before-vs-After table backed by `/api/analytics/comparison` with explicit calculation explanations.
8. **Disaster Simulator:** Launch and switch between **Coastal Cyclone**, **Metro Earthquake & Grid Outage**, and **Flash Flood Valley**; `Start`/`Pause`/`Resume`/`Step`/`Reset`; `1x`/`2x`/`5x` speed; weather/road overrides; stress-test waves; and live event logs.

---

## Technology Stack

- **Runtime:** Node.js `>= 22.14.0`
- **Language:** TypeScript (`shared/`, `server/`, `client/` npm workspaces)
- **Backend:** Express 4, Zod validation, Server-Sent Events (`SSE`), PostgreSQL (`pg`) or `node:sqlite` (`DatabaseSync` with WAL mode & foreign keys enforced)
- **Frontend:** React 19, Vite 6, custom CSS design system, inline SVG icons, SVG tactical map, and SVG charts (zero external charting, mapping, or icon libraries)
- **Testing:** Node.js native test runner (`node --test`), `react-dom/server` render suite, and headless browser CDP verification

---

## Installation & Local Setup

### Prerequisites
- **Node.js `v22.14.0+`** (required for built-in `node:sqlite`)
- **npm `10+`**

### 1. Install Dependencies
```bash
npm install
```

### 2. Configure Environment (Optional)
Copy `.env.example` to `.env` if you want to customize ports or database paths. The deterministic six-agent platform runs completely out-of-the-box with no external API keys.
```bash
cp .env.example .env
```

### 3. Initialize & Verify the Database

Set `DATABASE_URL` to a PostgreSQL connection string to use PostgreSQL. With no `DATABASE_URL`, the server uses `DATABASE_PATH` or `server/data/reliefmesh.sqlite`. Tests explicitly use `:memory:` SQLite. The database initializer applies the ordered schema migrations and seeds the default scenario only when no simulations exist; it does not import rows from the local SQLite database.

Keep database credentials in environment variables; never commit them. `npm run db:init` creates/updates the schema and may seed a newly selected database. `npm run db:verify` reports schema and row counts.

```bash
npm run db:init
npm run db:verify
```

### 4. Run Locally (Development)
Starts both the Express backend (`http://localhost:4000`) and Vite frontend (`http://localhost:5173` with `/api` proxy):
```bash
npm run dev
```
Or run separately:
```bash
npm run dev:server
npm run dev:client
```

### 5. Production Build
```bash
npm run build
```

---

## API Overview

| Group | Endpoints |
| :--- | :--- |
| **Health & Snapshot** | `GET /api/health`, `GET /api/dashboard` |
| **Simulations** | `GET /api/simulations`, `POST /api/simulations`, `POST /api/simulations/:id/control`, `POST /api/simulations/:id/stress-test` |
| **Incidents** | `GET /api/incidents`, `POST /api/incidents`, `PATCH /api/incidents/:id` |
| **Human Approval & Fleet** | `GET /api/proposals`, `POST /api/proposals/:id/approve`, `POST /api/proposals/:id/reject`, `GET /api/dispatches`, `POST /api/dispatches`, `GET /api/vehicles` |
| **Roads & Weather (Simulated)** | `GET /api/roads`, `PATCH /api/roads/:id`, `GET /api/weather`, `POST /api/weather/override` |
| **Shelters & Supplies** | `GET /api/shelters`, `PATCH /api/shelters/:id`, `GET /api/supplies`, `POST /api/supplies/allocate` |
| **Agents, Analytics & Stream** | `GET /api/agents/decisions`, `GET /api/agents/action-plans`, `POST /api/agents/run-cycle`, `GET /api/analytics/comparison`, `GET /api/events`, `GET /api/stream` (SSE) |

---

## Testing & Verification

```bash
# Run all server (Phase 2 & Phase 3) and client (Phase 4) automated tests
npm test

# TypeScript typechecking across shared, server, and client
npm run typecheck

# Full workspace production build
npm run build

# Database schema, row-count, and integrity verification
npm run db:verify
```

---

## Screenshots

> Add real captured screenshots here prior to public release (kept out of initial repo to keep Git size minimal):

- `<!-- ![Command Centre](docs/screenshots/command-centre.png) -->` *(Placeholder: Command Centre KPI overview & alerts)*
- `<!-- ![Live Tactical Map](docs/screenshots/tactical-map.png) -->` *(Placeholder: Interactive SVG Tactical Map & Inspector)*
- `<!-- ![Fleet & Approval Gate](docs/screenshots/fleet-approval.png) -->` *(Placeholder: Human-in-the-loop Dispatch Proposal Approval)*
- `<!-- ![AI Agent Control Room](docs/screenshots/agent-control-room.png) -->` *(Placeholder: Six-Agent Pipeline & Conflict Resolution)*

---

## Limitations & Scope

- **Simulated Telemetry:** Weather, road degradation, vehicle movement, and shelter intake evolve deterministically inside SQLite rather than connecting to external GIS, traffic, or meteorological APIs.
- **No Built-in Auth/RBAC:** Dispatcher identity (`reviewedBy`) defaults to `human_dispatcher` for streamlined local evaluation; multi-user authentication is outside the current scope.
- **Node 22 `node:sqlite` Warning:** Node.js `v22.14.0` prints an `ExperimentalWarning` for `node:sqlite` on backend startup; all WAL transactions and foreign-key constraints operate normally.
