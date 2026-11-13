"""Read-only access to the retired wallet/paper_trades ledger.

New orders must use ``app.paper_trading.engine`` and the accounts/orders/fills
ledger. These helpers remain only for archived-history inspection.
"""
from __future__ import annotations

from datetime import datetime, timezone
from typing import Optional, List

from ..db.database import get_connection
from ..core.logging import log


class LegacyLedgerReadOnlyError(RuntimeError):
    """Raised when old code attempts to mutate archived paper history."""


def _iso(dt: datetime) -> str:
    return dt.astimezone(timezone.utc).isoformat() if dt.tzinfo else dt.replace(tzinfo=timezone.utc).isoformat()


def get_wallet_balance() -> float:
    conn = get_connection()
    try:
        row = conn.execute("SELECT balance FROM wallet WHERE id=1").fetchone()
        return float(row["balance"]) if row else 0.0
    finally:
        conn.close()


def update_wallet(balance: float) -> None:
    raise LegacyLedgerReadOnlyError("legacy wallet is read-only; use the canonical paper account")


def open_trade(symbol: str, side: str, quantity: int, entry_price: float, stop: Optional[float], target: Optional[float], max_loss: Optional[float], data_as_of: Optional[str], provider: Optional[str]) -> dict:
    raise LegacyLedgerReadOnlyError("legacy paper_trades are read-only; use /api/v1/paper/orders")


def close_trade(trade_id: int, exit_price: float) -> dict:
    raise LegacyLedgerReadOnlyError("legacy paper_trades are read-only; submit a canonical SELL order")


def list_trades(status: Optional[str] = None) -> List[dict]:
    conn = get_connection()
    try:
        if status:
            rows = conn.execute("SELECT * FROM paper_trades WHERE status=? ORDER BY id DESC", (status,)).fetchall()
        else:
            rows = conn.execute("SELECT * FROM paper_trades ORDER BY id DESC").fetchall()
        return [dict(r) for r in rows]
    finally:
        conn.close()


def simulated_pnl_summary() -> dict:
    trades = list_trades()
    realized = sum(t.get("pnl") or 0 for t in trades if t["status"] == "closed")
    open_count = sum(1 for t in trades if t["status"] == "open")
    return {"realized_pnl": round(realized, 2), "open_trades": open_count, "total_trades": len(trades), "note": "Simulated P&L only. Not real money."}
