"""SQLite database access and migrations."""
from __future__ import annotations

import contextlib
import hashlib
import sqlite3
from pathlib import Path
from datetime import datetime, timezone

from ..core.config import DB_PATH, INITIAL_VIRTUAL_CAPITAL_PAISE
from ..core.logging import log

MIGRATIONS_DIR = Path(__file__).parent / "migrations"


def get_connection() -> sqlite3.Connection:
    conn = sqlite3.connect(str(DB_PATH), timeout=10.0)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON")
    conn.execute("PRAGMA busy_timeout = 10000")
    return conn


@contextlib.contextmanager
def database():
    conn = get_connection()
    try:
        yield conn
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()


def _applied_versions(conn: sqlite3.Connection) -> set[int]:
    try:
        rows = conn.execute("SELECT version FROM migrations").fetchall()
        return {r["version"] for r in rows}
    except sqlite3.OperationalError:
        return set()


def _logical_digest(conn: sqlite3.Connection) -> str:
    digest = hashlib.sha256()
    for statement in conn.iterdump():
        digest.update(statement.encode("utf-8"))
        digest.update(b"\n")
    return digest.hexdigest()


def _verified_backup(conn: sqlite3.Connection, version: int) -> Path:
    """Create and verify an immutable SQLite snapshot before migrating an existing DB."""
    backup_path = DB_PATH.with_name(f"{DB_PATH.name}.before-migration-v{version}.bak")
    source_digest = _logical_digest(conn)

    if backup_path.exists():
        backup = sqlite3.connect(str(backup_path))
        try:
            integrity = backup.execute("PRAGMA integrity_check").fetchone()[0]
            if integrity != "ok" or _logical_digest(backup) != source_digest:
                raise RuntimeError(f"Existing migration backup failed verification: {backup_path}")
        finally:
            backup.close()
        return backup_path

    backup = sqlite3.connect(str(backup_path))
    try:
        conn.backup(backup)
        backup.commit()
        integrity = backup.execute("PRAGMA integrity_check").fetchone()[0]
        if integrity != "ok" or _logical_digest(backup) != source_digest:
            raise RuntimeError(f"Migration backup failed verification: {backup_path}")
    except Exception:
        backup.close()
        backup_path.unlink(missing_ok=True)
        raise
    backup.close()
    return backup_path


def _migrate_existing_trades(conn: sqlite3.Connection) -> None:
    """Copy the existing accounts/trades ledger into the canonical append-only tables.

    Wallet/paper_trades are intentionally not read or modified here.
    """
    account = conn.execute("SELECT id, cash_paise, initial_capital_paise FROM accounts WHERE id=1").fetchone()
    if account is None:
        initial_capital = INITIAL_VIRTUAL_CAPITAL_PAISE
        conn.execute(
            "INSERT INTO accounts(id, cash_paise, initial_capital_paise) VALUES (1, ?, ?)",
            (initial_capital, initial_capital),
        )
        account_cash = initial_capital
    else:
        initial_capital = int(account["initial_capital_paise"])
        account_cash = int(account["cash_paise"])

    rows = conn.execute(
        "SELECT id, symbol, side, quantity, price_paise, occurred_at, data_source, is_mock "
        "FROM trades ORDER BY id"
    ).fetchall()
    quantities: dict[str, int] = {}
    bases: dict[str, int] = {}
    expected_cash = initial_capital
    now = datetime.now(timezone.utc).isoformat()

    for row in rows:
        symbol = str(row["symbol"]).strip().upper()
        side = str(row["side"]).upper()
        quantity = int(row["quantity"])
        price = int(row["price_paise"])
        if not symbol or side not in ("BUY", "SELL") or quantity <= 0 or price <= 0:
            raise RuntimeError(f"Invalid canonical trade row {row['id']}; refusing migration")

        current_qty = quantities.get(symbol, 0)
        current_basis = bases.get(symbol, 0)
        if side == "SELL" and quantity > current_qty:
            raise RuntimeError(
                f"Canonical trade history oversells {symbol} at row {row['id']}; refusing migration"
            )

        request_hash = hashlib.sha256(
            f"legacy:{row['id']}:{symbol}:{side}:{quantity}:{price}".encode("utf-8")
        ).hexdigest()
        cursor = conn.execute(
            """INSERT INTO orders(
                   client_order_id, request_hash, symbol, side, quantity, order_type, status,
                   confirmed, quote_price_paise, quote_as_of, provider, is_mock, submitted_at, source
               ) VALUES (?, ?, ?, ?, ?, 'MARKET', 'FILLED', 0, ?, ?, ?, ?, ?, 'legacy-trades')""",
            (
                f"legacy-trade-{row['id']}", request_hash, symbol, side, quantity, price,
                row["occurred_at"], row["data_source"] or "unknown", int(bool(row["is_mock"])),
                row["occurred_at"],
            ),
        )
        order_id = cursor.lastrowid
        realized = 0
        cost_basis = 0
        if side == "BUY":
            quantities[symbol] = current_qty + quantity
            bases[symbol] = current_basis + quantity * price
            expected_cash -= quantity * price
        else:
            cost_basis = current_basis * quantity // current_qty
            realized = quantity * price - cost_basis
            quantities[symbol] = current_qty - quantity
            bases[symbol] = current_basis - cost_basis
            expected_cash += quantity * price
        conn.execute(
            """INSERT INTO fills(
                   order_id, symbol, side, quantity, price_paise, cost_basis_paise,
                   realized_pnl_paise, occurred_at, data_source, is_mock
               ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
            (
                order_id, symbol, side, quantity, price, cost_basis, realized,
                row["occurred_at"], row["data_source"] or "unknown", int(bool(row["is_mock"])),
            ),
        )
        conn.execute(
            """INSERT INTO risk_decisions(order_id, accepted, policy_version, reasons_json, evaluated_at)
               VALUES (?, 0, 'legacy-import', '["Historical risk decision unavailable"]', ?)""",
            (order_id, now),
        )

    if expected_cash != account_cash:
        raise RuntimeError(
            "Canonical account cash does not reconcile to its trades; refusing migration"
        )

    for symbol, quantity in quantities.items():
        if quantity:
            conn.execute(
                "INSERT INTO positions(symbol, quantity, cost_basis_paise, updated_at) VALUES (?, ?, ?, ?)",
                (symbol, quantity, bases[symbol], now),
            )


def run_migrations() -> None:
    conn = get_connection()
    try:
        # Never initialize an unrelated, existing SQLite database in place.
        existing_tables = {
            row["name"] for row in conn.execute(
                "SELECT name FROM sqlite_master WHERE type='table'"
            ).fetchall()
        }
        if existing_tables and not {"accounts", "trades"}.issubset(existing_tables):
            raise RuntimeError(
                f"Existing database at {DB_PATH} is not the canonical NexusTrade account database; refusing migration"
            )

        applied = _applied_versions(conn)
        pending = []
        for sql_file in sorted(MIGRATIONS_DIR.glob("*.sql")):
            version = int(sql_file.name.split("_")[0])
            if version not in applied:
                pending.append((version, sql_file))

        # Back up an existing DB before the first schema or data mutation.
        if pending and DB_PATH.exists() and DB_PATH.stat().st_size:
            backup_path = _verified_backup(conn, pending[0][0])
            log.info("verified database backup created before migration: %s", backup_path)

        conn.execute("""CREATE TABLE IF NOT EXISTS migrations (
            version INTEGER PRIMARY KEY,
            applied_at TEXT NOT NULL
        )""")
        conn.commit()
        applied = _applied_versions(conn)
        for sql_file in sorted(MIGRATIONS_DIR.glob("*.sql")):
            version = int(sql_file.name.split("_")[0])
            if version in applied:
                continue
            log.info("applying migration %s", sql_file.name)
            script = sql_file.read_text()
            conn.executescript(script)
            if version == 2:
                conn.execute("BEGIN IMMEDIATE")
                _migrate_existing_trades(conn)
            conn.execute(
                "INSERT OR IGNORE INTO migrations(version, applied_at) VALUES (?, ?)",
                (version, datetime.now(timezone.utc).isoformat()),
            )
            conn.commit()
        # seed accounts if empty
        try:
            cur = conn.execute("SELECT COUNT(*) c FROM accounts")
            if cur.fetchone()["c"] == 0:
                conn.execute(
                    "INSERT INTO accounts(id, cash_paise, initial_capital_paise) VALUES (1, ?, ?)",
                    (INITIAL_VIRTUAL_CAPITAL_PAISE, INITIAL_VIRTUAL_CAPITAL_PAISE),
                )
                conn.commit()
        except sqlite3.OperationalError:
            pass
        log.info("migrations complete, db=%s", DB_PATH)
    finally:
        conn.close()
