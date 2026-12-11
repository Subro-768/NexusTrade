<p align="center">
  <img src="NEXUSTRADE/assets/nexustrade.svg" alt="NexusTrade logo" width="112" />
</p>

<h1 align="center">NexusTrade</h1>
<p align="center">A local-first desktop workspace for Indian-market research and simulated paper trading.</p>

<p align="center">
  <a href="https://github.com/Subro-768/NexusTrade">Source repository</a> ·
  <a href="docs/PROJECT_STATUS.md">Architecture and project analysis</a>
</p>

NexusTrade combines a React and TypeScript desktop interface, a Tauri shell, and a local FastAPI service. It is designed to make market-data provenance and paper-order review visible to the user.

> **Paper trading only.** NexusTrade does not connect to a broker or place real-money orders. The configured market-data provider is deterministic mock data. News, options, alerts, and some research views use clearly labeled illustrative fixtures.

## Workspace at a glance

![NexusTrade system architecture](docs/assets/system-architecture.svg)

### Paper-order review

![Paper-order review and validation flow](docs/assets/order-review-flow.svg)

## Current capabilities

- Desktop workspaces for dashboard, instrument search, watchlist, portfolio, charts, options research, paper trading, research, alerts, news, history, and settings.
- Market-data status labels for mock, live, delayed, stale, and unavailable states; this checkout currently uses the mock provider.
- A canonical SQLite paper ledger with server-generated order previews, deterministic risk checks, idempotency keys, and explicit user confirmation.
- A local API boundary restricted to loopback addresses, with request validation, constrained CORS, and sanitized error responses.
- Optional local-model research integration. AI is disabled by default; NexusTrade does not install Ollama or download model weights.

## Technology

| Layer | Technology |
|---|---|
| Desktop UI | React, TypeScript, Vite |
| Desktop shell | Tauri 2, Rust |
| Local API | FastAPI, Pydantic |
| Persistence | SQLite |
| Market-data default | Deterministic mock provider |

## Repository layout

```text
NEXUSTRADE/   React frontend and active Tauri application
server/       FastAPI application, SQLite access, migrations, and tests
docs/         Architecture diagrams and project status analysis
```

The repository intentionally excludes local databases, environment files, dependency folders, build output, and agent working notes. The active desktop configuration is `NEXUSTRADE/src-tauri/`.

## Development setup

### Frontend

```bash
cd NEXUSTRADE
npm ci
npm test -- --run
npm run build
```

### Desktop release executable (Linux)

```bash
cd NEXUSTRADE
npm run tauri -- build --no-bundle
```

The release executable is written to `NEXUSTRADE/src-tauri/target/release/nexustrade`. The desktop launcher runs this production binary rather than starting Vite or compiling at each launch.

### Local API

Create a Python virtual environment, install `server/requirements.txt`, then start the API with `server/scripts/start_backend.sh`. The API defaults to `127.0.0.1:8765` and AI defaults to disabled.

**Database note:** the FastAPI lifespan applies pending migrations at startup. Before starting the API with an existing account database, inspect the selected path and preserve a verified backup. For isolated development, set `NEXUSTRADE_DB_PATH` to a disposable database path. No database file is included in this repository.

## Current status

See [the detailed project status analysis](docs/PROJECT_STATUS.md) for component boundaries, data flow, safeguards, fixture provenance, known gaps, and verification history.
