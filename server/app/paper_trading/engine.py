"""Canonical long-only paper ledger. All account mutations are transactional."""
from __future__ import annotations

import hashlib
import json
from datetime import datetime, timezone

from app.core.config import INITIAL_VIRTUAL_CAPITAL_PAISE
from app.db.database import database
from app.market_data.models import Quote
from app.market_data.service import is_stale, latest_quote
from app.paper_trading.models import (
    AccountSummary, OpenPosition, PaperOrderPreview, PaperOrderPreviewRequest,
    PaperOrderRequest, QuoteProvenance, RiskCheck, RiskDecisionResponse, TradeRecord,
)
from app.risk.engine import RiskError, validate_order

POLICY_VERSION = "long-only-cash-v1"


def _utc_iso(value: datetime | None = None) -> str:
    value = value or datetime.now(timezone.utc)
    if value.tzinfo is None:
        value = value.replace(tzinfo=timezone.utc)
    return value.astimezone(timezone.utc).isoformat()


def _price_paise(quote: Quote) -> int:
    price = int(round(quote.price * 100))
    if price <= 0:
        raise RiskError("quote price must be positive")
    return price


def _request_hash(order: PaperOrderRequest) -> str:
    canonical = json.dumps(
        {"symbol": order.symbol.upper(), "side": order.side, "quantity": order.quantity, "order_type": order.order_type},
        sort_keys=True,
        separators=(",", ":"),
    )
    return hashlib.sha256(canonical.encode("utf-8")).hexdigest()


def _record_from_row(row) -> TradeRecord:
    return TradeRecord(
        id=row["id"],
        order_id=row["order_id"],
        symbol=row["symbol"],
        side=row["side"],
        quantity=row["quantity"],
        price_paise=row["price_paise"],
        occurred_at=datetime.fromisoformat(row["occurred_at"]),
        data_source=row["data_source"],
        is_mock=bool(row["is_mock"]),
        realized_pnl_paise=row["realized_pnl_paise"],
        risk_decision=RiskDecisionResponse(accepted=True, policy_version=POLICY_VERSION, reasons=[]),
    )


def _existing_order(conn, order: PaperOrderRequest, request_hash: str) -> TradeRecord | None:
    row = conn.execute(
        "SELECT id, request_hash FROM orders WHERE client_order_id=?",
        (order.client_order_id,),
    ).fetchone()
    if row is None:
        return None
    if row["request_hash"] != request_hash:
        raise RiskError("client_order_id was already used for a different order")
    fill = conn.execute(
        """SELECT f.id, f.order_id, f.symbol, f.side, f.quantity, f.price_paise,
                  f.occurred_at, f.data_source, f.is_mock, f.realized_pnl_paise
           FROM fills f WHERE f.order_id=?""",
        (row["id"],),
    ).fetchone()
    if fill is None:
        raise RiskError("idempotency record exists without a fill; manual recovery required")
    return _record_from_row(fill)


def record_order(order: PaperOrderRequest, quote: Quote) -> TradeRecord:
    """Validate and commit one order, cash update, fill, risk decision and position atomically."""
    if not order.confirm:
        raise RiskError("explicit user confirmation is required")
    symbol = order.symbol.strip().upper()
    request_hash = _request_hash(order)

    with database() as conn:
        conn.execute("BEGIN IMMEDIATE")
        prior = _existing_order(conn, order, request_hash)
        if prior is not None:
            return prior

        if quote.symbol.strip().upper() != symbol:
            raise RiskError("quote symbol does not match requested instrument")
        price = _price_paise(quote)
        if is_stale(quote):
            raise RiskError("market quote is stale or future-dated")
        if not quote.provider:
            raise RiskError("quote provider is missing")
        submitted_at = _utc_iso()
        quote_as_of = _utc_iso(quote.as_of)

        account = conn.execute("SELECT * FROM accounts WHERE id=1").fetchone()
        if account is None:
            raise RiskError("paper account is not initialized")
        pos = conn.execute("SELECT quantity, cost_basis_paise FROM positions WHERE symbol=?", (symbol,)).fetchone()
        current_quantity = int(pos["quantity"]) if pos else 0
        cash = int(account["cash_paise"])

        validate_order(
            side=order.side,
            quantity=order.quantity,
            price_paise=price,
            cash_paise=cash,
            position=current_quantity,
        )

        cost_basis = 0
        realized_pnl = 0
        if order.side == "BUY":
            new_quantity = current_quantity + order.quantity
            new_basis = (int(pos["cost_basis_paise"]) if pos else 0) + order.quantity * price
            new_cash = cash - order.quantity * price
        else:
            assert pos is not None
            current_basis = int(pos["cost_basis_paise"])
            cost_basis = current_basis * order.quantity // current_quantity
            realized_pnl = order.quantity * price - cost_basis
            new_quantity = current_quantity - order.quantity
            new_basis = current_basis - cost_basis
            new_cash = cash + order.quantity * price

        cursor = conn.execute(
            """INSERT INTO orders(
                   client_order_id, request_hash, symbol, side, quantity, order_type, status,
                   confirmed, quote_price_paise, quote_as_of, provider, is_mock, submitted_at, source
               ) VALUES (?, ?, ?, ?, ?, ?, 'FILLED', 1, ?, ?, ?, ?, ?, 'app')""",
            (
                order.client_order_id, request_hash, symbol, order.side, order.quantity,
                order.order_type, price, quote_as_of, quote.provider, int(quote.mock), submitted_at,
            ),
        )
        order_id = cursor.lastrowid
        fill_cursor = conn.execute(
            """INSERT INTO fills(
                   order_id, symbol, side, quantity, price_paise, cost_basis_paise,
                   realized_pnl_paise, occurred_at, data_source, is_mock
               ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
            (
                order_id, symbol, order.side, order.quantity, price, cost_basis,
                realized_pnl, submitted_at, quote.provider, int(quote.mock),
            ),
        )
        conn.execute(
            """INSERT INTO risk_decisions(order_id, accepted, policy_version, reasons_json, evaluated_at)
               VALUES (?, 1, ?, '[]', ?)""",
            (order_id, POLICY_VERSION, submitted_at),
        )
        conn.execute("UPDATE accounts SET cash_paise=? WHERE id=1", (new_cash,))
        if new_quantity:
            conn.execute(
                """INSERT INTO positions(symbol, quantity, cost_basis_paise, updated_at)
                   VALUES (?, ?, ?, ?)
                   ON CONFLICT(symbol) DO UPDATE SET quantity=excluded.quantity,
                       cost_basis_paise=excluded.cost_basis_paise, updated_at=excluded.updated_at""",
                (symbol, new_quantity, new_basis, submitted_at),
            )
        else:
            conn.execute("DELETE FROM positions WHERE symbol=?", (symbol,))

        return TradeRecord(
            id=fill_cursor.lastrowid,
            order_id=order_id,
            symbol=symbol,
            side=order.side,
            quantity=order.quantity,
            price_paise=price,
            occurred_at=datetime.fromisoformat(submitted_at),
            data_source=quote.provider,
            is_mock=quote.mock,
            realized_pnl_paise=realized_pnl,
            risk_decision=RiskDecisionResponse(accepted=True, policy_version=POLICY_VERSION, reasons=[]),
        )


def preview_order(order: PaperOrderPreviewRequest, quote: Quote) -> PaperOrderPreview:
    """Return server-derived estimated cost and risk checks without mutating state."""
    symbol = order.symbol.strip().upper()
    if quote.symbol.strip().upper() != symbol:
        raise RiskError("quote symbol does not match requested instrument")
    price = _price_paise(quote)
    stale = is_stale(quote)
    with database() as conn:
        account = conn.execute("SELECT cash_paise FROM accounts WHERE id=1").fetchone()
        if account is None:
            raise RiskError("paper account is not initialized")
        position = conn.execute("SELECT quantity FROM positions WHERE symbol=?", (symbol,)).fetchone()
    cash = int(account["cash_paise"])
    available_position = int(position["quantity"]) if position else 0
    notional = price * order.quantity
    checks = [
        RiskCheck(name="quote_fresh", passed=not stale, reason="Quote is current" if not stale else "Quote is stale or future-dated"),
        RiskCheck(name="quote_provider", passed=bool(quote.provider), reason="Quote provider is identified" if quote.provider else "Quote provider is missing"),
        RiskCheck(name="quantity", passed=1 <= order.quantity <= 1_000_000, reason="Quantity is within supported limits"),
    ]
    if order.side == "BUY":
        checks.append(RiskCheck(name="available_cash", passed=notional <= cash, reason="Sufficient cash" if notional <= cash else "Insufficient cash for estimated order value"))
    else:
        checks.append(RiskCheck(name="available_position", passed=available_position >= order.quantity, reason="Sufficient position" if available_position >= order.quantity else "Insufficient position to sell"))
    return PaperOrderPreview(
        symbol=symbol, side=order.side, quantity=order.quantity, order_type=order.order_type,
        estimated_price_paise=price, estimated_total_paise=notional,
        available_cash_paise=cash, available_position_quantity=available_position,
        risk_checks=checks, quote=QuoteProvenance(
            provider=quote.provider, is_mock=quote.mock, as_of=quote.as_of, is_stale=stale,
        ), executable=all(check.passed for check in checks),
    )


def trade_history() -> list[TradeRecord]:
    with database() as conn:
        rows = conn.execute(
            """SELECT f.id, f.order_id, f.symbol, f.side, f.quantity, f.price_paise,
                      f.occurred_at, f.data_source, f.is_mock, f.realized_pnl_paise
               FROM fills f ORDER BY f.id DESC"""
        ).fetchall()
        return [_record_from_row(row) for row in rows]


def get_account_cash_paise() -> int:
    with database() as conn:
        row = conn.execute("SELECT cash_paise FROM accounts WHERE id=1").fetchone()
        if row is None:
            raise RiskError("paper account is not initialized")
        return int(row["cash_paise"])


def account_summary() -> AccountSummary:
    with database() as conn:
        account = conn.execute("SELECT * FROM accounts WHERE id=1").fetchone()
        if account is None:
            raise RiskError("paper account is not initialized")
        reset = conn.execute("SELECT MAX(occurred_at) AS last_reset FROM account_resets").fetchone()
        last_reset = reset["last_reset"] if reset else None
        if last_reset:
            realized = conn.execute(
                "SELECT COALESCE(SUM(realized_pnl_paise), 0) AS total FROM fills WHERE side='SELL' AND occurred_at>?",
                (last_reset,),
            ).fetchone()["total"]
        else:
            realized = conn.execute(
                "SELECT COALESCE(SUM(realized_pnl_paise), 0) AS total FROM fills WHERE side='SELL'"
            ).fetchone()["total"]
        position_rows = conn.execute("SELECT * FROM positions ORDER BY symbol").fetchall()

    positions: list[OpenPosition] = []
    missing: list[str] = []
    unrealized_total = 0
    market_value_total = 0
    for row in position_rows:
        quantity = int(row["quantity"])
        basis = int(row["cost_basis_paise"])
        quote = latest_quote(row["symbol"])
        if quote is None or is_stale(quote) or quote.symbol.strip().upper() != row["symbol"]:
            missing.append(row["symbol"])
            positions.append(OpenPosition(
                symbol=row["symbol"], quantity=quantity,
                average_price_paise=(basis // quantity), cost_basis_paise=basis,
            ))
            continue
        current_price = _price_paise(quote)
        market_value = current_price * quantity
        unrealized = market_value - basis
        market_value_total += market_value
        unrealized_total += unrealized
        positions.append(OpenPosition(
            symbol=row["symbol"], quantity=quantity,
            average_price_paise=(basis // quantity), cost_basis_paise=basis,
            current_price_paise=current_price, market_value_paise=market_value,
            unrealized_pnl_paise=unrealized, data_source=quote.provider,
            as_of=quote.as_of, is_mock=quote.mock, is_stale=False,
        ))

    complete = not missing
    cash = int(account["cash_paise"])
    return AccountSummary(
        initial_capital_paise=int(account["initial_capital_paise"]),
        cash_paise=cash,
        equity_paise=(cash + market_value_total) if complete else None,
        realized_pnl_paise=int(realized or 0),
        unrealized_pnl_paise=unrealized_total if complete else None,
        positions={p.symbol: p.quantity for p in positions},
        open_positions=positions,
        valuation_complete=complete,
        missing_quote_symbols=missing,
    )


def reset_account(*, confirm: bool) -> dict:
    if not confirm:
        raise RiskError("explicit user confirmation is required to reset the paper account")
    now = _utc_iso()
    with database() as conn:
        conn.execute("BEGIN IMMEDIATE")
        account = conn.execute("SELECT * FROM accounts WHERE id=1").fetchone()
        if account is None:
            raise RiskError("paper account is not initialized")
        if conn.execute("SELECT 1 FROM positions LIMIT 1").fetchone():
            raise RiskError("close all open positions before resetting the paper account")
        initial = int(account["initial_capital_paise"])
        conn.execute("UPDATE accounts SET cash_paise=? WHERE id=1", (initial,))
        conn.execute("INSERT INTO account_resets(cash_paise, occurred_at) VALUES (?, ?)", (initial, now))
    return {"reset": True, "cash_paise": initial, "occurred_at": now, "history_preserved": True}
