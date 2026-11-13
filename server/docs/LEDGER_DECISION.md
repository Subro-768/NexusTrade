# Paper ledger authority and migration record

## Approved data policy

The `accounts` / `trades` model is the starting point for the canonical paper
account. New orders, fills, risk decisions, cash movements, and position
projections use the canonical `accounts`, `orders`, `fills`, `positions`, and
`risk_decisions` tables. The old `wallet` / `paper_trades` dataset is archived
and read-only. It is not replayed or reconciled into the canonical account.

The active versioned routes previously called `paper_trading/service.py` and
therefore wrote to `wallet` / `paper_trades`; the route now uses the canonical
engine. The old `/paper/trades` POST and close routes return HTTP 410 and do not
write to either ledger.

## Read-only inspection before migration

Inspection date: 2026-11-10 (Asia/Kolkata). No account symbols or trade details
are copied into this report.

| Database | Role/schema | Account and history counts |
|---|---|---|
| `/home/subro/.local/share/nexustrade/nexustrade.sqlite3` | Active default path from `NEXUSTRADE_` settings | `accounts`: 1 row, cash ₹1,000.00, initial capital ₹1,000.00; `trades`: 0 rows. Legacy `wallet`: 1 row, ₹14.80; legacy `paper_trades`: 2 rows (1 open, 1 closed). |
| `/home/subro/Documents/APPS/NEXUSTRADE/server/NEXUSTRADE/data/nexustrade.db` | Separate older schema; not the configured default backend DB | `paper_trades`: 0 rows; `positions`: 0 rows; no `accounts` / `trades` tables. Left unchanged. |

The legacy wallet and trade records were not imported because they are a
separate ledger and do not reconcile with the chosen canonical account. The
canonical account begins at its existing ₹1,000.00 cash balance and has no
existing canonical trades to import. Migration code refuses to proceed if a
future existing canonical trade history oversells a position or does not
reconcile to the canonical account cash.

## Pre-migration backup

Before adding the canonical ledger migration, a byte-for-byte backup was made
at:

`/home/subro/.local/share/nexustrade/nexustrade.sqlite3.pre-canonical-20261110-0119-IST.bak`

The backup and source had matching SHA-256
`7d176e63954960b5bf1a73533e68a5736282f360803128c6b984914cc3ed196a`; SQLite
`PRAGMA integrity_check` returned `ok`. No schema migration has been run
against either existing database during implementation. On future startup,
the migration runner creates and verifies a database backup before applying
pending migrations; it refuses to initialize an unrelated existing database.

