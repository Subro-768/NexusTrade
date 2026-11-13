# Verification Report

## Phase 1 and canonical ledger work

- `python -m pytest -q` from `server/`: **25 passed**. Tests use a unique
  temporary SQLite database and never contact a running development backend.
- The suite covers paper-account seeding, account/cash arithmetic, partial sell,
  realized and unrealized P&L, equity reconciliation, order confirmation,
  idempotency, long-only rejection, stale quote rejection, concurrent BUY
  overspend protection, migration backup verification, legacy-data preservation,
  and legacy-route write rejection.
- A read-only copy of the existing app database was migrated in `/tmp`. The
  copy retained the ₹1,000 canonical `accounts` balance, imported zero canonical
  trades, preserved the legacy wallet and two legacy records, passed SQLite
  integrity check, and left the original database hash unchanged.
- The actual user database has **not** been migrated by this implementation.
  Its pre-migration backup is documented in `LEDGER_DECISION.md`.

## Frontend

- `npm test` from `NEXUSTRADE/`: **1 test passed**. The API client uses mocked
  fetch responses; the test does not contact the running application backend.
- `npm run build` from `NEXUSTRADE/`: **passed** (`tsc -b` and Vite production
  build).

No live market provider, broker integration, real-money order path, or model
download was added.
