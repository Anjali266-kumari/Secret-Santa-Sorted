# Secret Santa, Sorted.

A Secret Santa web application with a React/Vite/TypeScript frontend (`frontend/`) and a Node.js backend (`backend/`) designed for AWS Lambda, Cognito, DynamoDB, and API Gateway — wired to run locally with **Docker DynamoDB Local** and development-only fictional authentication (zero AWS account or credentials required).

## Repository Layout

```text
E:\hackathon\
├── frontend\           # React + Vite + TypeScript client
├── backend\            # AWS Lambda/SAM backend + local DynamoDB dev adapter
├── docker-compose.yml  # DynamoDB Local container + persistent Docker volume
├── PRD.md              # Product Requirements Document
└── README.md
```

## Local Setup (Windows PowerShell, No AWS Account Needed)

### Prerequisites
- Node.js 22 or later (tested on Node v24.12.0)
- Docker Desktop (for running `amazon/dynamodb-local` locally)
- Internet access **once** for the initial `docker compose pull` if `amazon/dynamodb-local` is not already cached locally

### 1. Start Docker Desktop and DynamoDB Local
Start Docker Desktop from the Start Menu (or run `docker desktop start`), wait until the engine is ready, then run from `E:\hackathon`:

```powershell
cd E:\hackathon
docker compose up -d
```

To verify the container is running:
```powershell
docker compose ps
```

### 2. Install Dependencies (if not already installed)
```powershell
cd E:\hackathon
npm --prefix frontend install
npm --prefix backend install
npm --prefix backend\src install
```

### 3. Initialize the Local DynamoDB Table and Fictional Seed Data
```powershell
cd E:\hackathon
npm --prefix backend run db:init
```
This creates the `secret-santa-local-exchanges` table on `http://127.0.0.1:8000` using dummy credentials (`local`/`local`) and seeds 3 fictional exchanges (`The Winter Circle`, `Friendsmas 2026`, `The 2025 Exchange`) with dynamic future dates. Data persists in the `frontend_dynamodb_local_data` Docker volume across container restarts.

To reset demo data at any time:
```powershell
cd E:\hackathon
npm --prefix backend run db:reset
```
You can also click **Reset demo** in the app header or Settings page while running locally.

### 4. Start the Local Backend Dev Server
In PowerShell Terminal 1:
```powershell
cd E:\hackathon
npm --prefix backend run dev
```
The local API listens on `http://127.0.0.1:3001` and wraps `backend/src/api.mjs` (`makeHandler`) with development-only fictional authentication.

### 5. Start the Frontend
In PowerShell Terminal 2:
```powershell
cd E:\hackathon
npm --prefix frontend run dev
```
Open `http://127.0.0.1:5173`. Vite proxies `/events` and `/__dev` to `http://127.0.0.1:3001`.

## Exploring the Local Demo

- Use **Explore the demo instead** on `/login` or pick any fictional persona (`Alex Morgan`, `Sophie Chen`, `James Wilson`, `Maya Patel`, `Oliver Reed`, `Emma Brooks`) from the top-right **DEV DEMO** switcher.
- **The Winter Circle** (`11111111-1111-4111-8111-111111111111`) is `OPEN` and organised by Alex — switch to Emma Brooks and join via `/join`, edit wishlists, configure restrictions, and run the draw.
- **Friendsmas 2026** (`22222222-2222-4222-8222-222222222222`) is `DRAWN` and organised by Sophie — test private recipient reveals, updating gift status (`Not started` → `Shopping` → `Purchased` → `Sent`), and minimum-change dropout recovery.
- **Important Security Note:** Local fictional authentication (`backend/local/dev-server.mjs` and `frontend/src/services/auth.ts`) is strictly development-only and refuses to run when `NODE_ENV=production` or `AWS_LAMBDA_FUNCTION_NAME` is set, or in production Vite builds (`import.meta.env.PROD`).

## Verification & Tests

### Checks That Run Without Docker
```powershell
cd E:\hackathon
npm --prefix frontend run typecheck
npm --prefix frontend run build
npm --prefix frontend test
npm --prefix backend test
```

### DynamoDB Local Integration Tests (Requires Docker Desktop + DynamoDB Local Running)
After starting Docker and running `docker compose up -d`:
```powershell
cd E:\hackathon
node --test backend/test/dynamo-local.integration.test.mjs
```
This tests table initialization, DynamoDB Local persistence, non-participant `404` privacy, UUID invite joining, organiser assignment blindness, impossible `422` draws, post-draw dropout recovery, and demo reset.

### Stopping Docker
```powershell
cd E:\hackathon
docker compose down
```
*(Add `-v` only if you want to delete the `frontend_dynamodb_local_data` Docker volume.)*

## Routes

| Route | Purpose |
| --- | --- |
| `/` | Landing page |
| `/login`, `/signup` | Development-only demo account login and persona picker |
| `/dashboard` | Active and past exchanges, plus assignment-update banners |
| `/create` | Create an exchange (with organiser participation checkbox) |
| `/join` | Join an exchange by UUID or invitation link |
| `/exchange/:id` | Organiser or participant exchange overview |
| `/exchange/:id/restrictions` | Mutual exclusions (organiser, pre-draw) |
| `/exchange/:id/wishlist` | Private wishlist (with optional image URL) and delivery notes |
| `/exchange/:id/reveal` | Private recipient reveal and gift progress |
| `/exchange/:id/recovery` | Aggregate dropout recovery preview and confirmation |
| `/notifications`, `/settings` | Assignment/draw notices, persona switcher, and demo reset |

## Architecture

- `docker-compose.yml`: Runs `amazon/dynamodb-local` with a persistent Docker volume.
- `backend/src/matching.mjs`: Hungarian algorithm ($O(n^3)$) for draws and minimum-change dropout recovery.
- `backend/src/api.mjs`: Store-agnostic Lambda HTTP API handler enforcing privacy, validation, and optimistic concurrency.
- `backend/src/index.mjs` & `backend/template.yaml`: Production AWS Lambda + SAM template (kept separate from local dev adapters).
- `backend/local/`: Development-only DynamoDB Local adapter (`dynamo-store.mjs`), table init/reset scripts (`init-db.mjs`, `reset-db.mjs`), seed data (`seed.mjs`), and local HTTP server (`dev-server.mjs`).
- `frontend/src/model/types.ts`, `frontend/src/services/auth.ts`, `frontend/src/services/api.ts`: Frontend types, dev-only auth adapter, and HTTP API client.
