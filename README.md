# NexusTrade

NexusTrade is a desktop workspace for Indian-market research and simulated paper trading. It combines a React and TypeScript interface with a local FastAPI service and a Tauri desktop shell.

## Highlights

- Provider-aware market-data views that label mock, delayed, stale, and unavailable data.
- A canonical paper ledger with server-side previews and risk checks before a user-confirmed simulated order.
- Portfolio, watchlist, chart, options-research, and trade-history workspaces.
- A local-first API boundary; the desktop client targets `127.0.0.1`.
- Automated frontend and backend tests.

> **Safety:** This project is for research and simulated paper trading. It does not send orders to a broker or execute real-money trades. Market fixtures are labeled as simulated and are not live exchange data.

## Technology

React · TypeScript · Vite · Tauri · FastAPI · Pydantic · SQLite

## Project layout

- `NEXUSTRADE/` — desktop frontend and active Tauri application.
- `server/` — FastAPI service, market-data adapters, paper ledger, risk checks, and tests.

## Development

Install the frontend dependencies in `NEXUSTRADE/` with `npm ci`. Install the Python requirements from `server/` in a virtual environment. Start the local API with `server/scripts/start_backend.sh`; then run the desktop development app from `NEXUSTRADE/` with `npm run tauri dev`.

The API binds to `127.0.0.1:8765`. AI is disabled by default. The local SQLite database, generated assets, dependency folders, and environment files are excluded from Git.

## Verification

From `NEXUSTRADE/`:

```bash
npm test -- --run
npm run build
```

From `NEXUSTRADE/src-tauri/`:

```bash
cargo check --offline
```

From `server/`:

```bash
python -m pytest -q
```
