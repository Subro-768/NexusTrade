"""Canonical ledger migration, idempotency and legacy isolation checks."""
from __future__ import annotations

import sqlite3
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone
from pathlib import Path


def test_order_confirmation_idempotency_and_legacy_isolation(client):
    from app.db.database import get_connection

    body = {
        "client_order_id": "ledger-buy-0001",
        "symbol": "TATAMOTORS",
        "side": "BUY",
        "quantity": 1,
        "order_type": "MARKET",
        "confirm": True,
    }
    conn = get_connection()
    try:
        legacy_before = (
            conn.execute("SELECT balance FROM wallet WHERE id=1").fetchone()[0],
            conn.execute("SELECT COUNT(*) FROM paper_trades").fetchone()[0],
        )
    finally:
        conn.close()

    first = client.post("/api/v1/paper/orders", json=body)
    assert first.status_code == 200, first.text
    duplicate = client.post("/api/v1/paper/orders", json=body)
    assert duplicate.status_code == 200
    assert duplicate.json()["id"] == first.json()["id"]
    assert duplicate.json()["order_id"] == first.json()["order_id"]

    account = client.get("/api/v1/paper/account").json()
    assert account["cash_paise"] == 1_480
    assert account["positions"] == {"TATAMOTORS": 1}
    assert account["open_positions"][0]["cost_basis_paise"] == first.json()["price_paise"]

    conn = get_connection()
    try:
        assert conn.execute("SELECT COUNT(*) FROM orders").fetchone()[0] == 1
        assert conn.execute("SELECT COUNT(*) FROM fills").fetchone()[0] == 1
        assert conn.execute("SELECT COUNT(*) FROM risk_decisions WHERE accepted=1").fetchone()[0] == 1
        legacy_after = (
            conn.execute("SELECT balance FROM wallet WHERE id=1").fetchone()[0],
            conn.execute("SELECT COUNT(*) FROM paper_trades").fetchone()[0],
        )
        assert legacy_after == legacy_before
    finally:
        conn.close()

    # A reused id with changed intent is rejected, and an unowned SELL cannot short.
    changed = {**body, "quantity": 2}
    assert client.post("/api/v1/paper/orders", json=changed).status_code == 409
    oversell = {
        "client_order_id": "ledger-sell-0001", "symbol": "TATAMOTORS",
        "side": "SELL", "quantity": 2, "confirm": True,
    }
    assert client.post("/api/v1/paper/orders", json=oversell).status_code == 422


def test_backend_confirmation_is_required(client):
    response = client.post("/api/v1/paper/orders", json={
        "client_order_id": "ledger-no-confirm-1", "symbol": "TATAMOTORS",
        "side": "BUY", "quantity": 1,
    })
    assert response.status_code == 422
    assert "confirmation" in response.json()["message"]


def test_stale_quotes_are_rejected_for_orders(client, monkeypatch):
    from app.db.database import get_connection
    from app.market_data.service import market_data

    provider = market_data.provider
    instrument = provider.get_instrument("NSE", "TATAMOTORS")
    old_quote = provider.get_quote(instrument).model_copy(
        update={"as_of": datetime.now(timezone.utc) - timedelta(minutes=10)}
    )
    monkeypatch.setattr(provider, "get_quote", lambda _instrument: old_quote)
    market_data.invalidate()

    response = client.post("/api/v1/paper/orders", json={
        "client_order_id": "ledger-stale-0001", "symbol": "TATAMOTORS",
        "side": "BUY", "quantity": 1, "confirm": True,
    })
    assert response.status_code == 422
    assert "stale" in response.json()["message"]

    conn = get_connection()
    try:
        assert conn.execute("SELECT COUNT(*) FROM fills").fetchone()[0] == 0
        assert conn.execute("SELECT cash_paise FROM accounts WHERE id=1").fetchone()[0] == 100_000
    finally:
        conn.close()


def test_concurrent_buys_cannot_overspend():
    from datetime import datetime, timezone
    from app.db.database import get_connection
    from app.market_data.models import Quote
    from app.paper_trading.engine import get_account_cash_paise, record_order
    from app.paper_trading.models import PaperOrderRequest
    from app.risk.engine import RiskError

    now = datetime.now(timezone.utc)
    quote = Quote(symbol="RACE", price=600.0, provider="mock", as_of=now, mock=True)

    def submit(client_id):
        request = PaperOrderRequest(
            client_order_id=client_id, symbol="RACE", side="BUY", quantity=1, confirm=True
        )
        try:
            record_order(request, quote)
            return "filled"
        except RiskError:
            return "rejected"

    with ThreadPoolExecutor(max_workers=2) as pool:
        outcomes = list(pool.map(submit, ("race-order-0001", "race-order-0002")))
    assert sorted(outcomes) == ["filled", "rejected"]
    assert get_account_cash_paise() == 40_000

    conn = get_connection()
    try:
        assert conn.execute("SELECT COUNT(*) FROM fills").fetchone()[0] == 1
    finally:
        conn.close()


def test_database_connection_enables_foreign_keys_and_rolls_back_on_error():
    import pytest
    from app.db.database import database, get_connection

    conn = get_connection()
    try:
        assert conn.execute("PRAGMA foreign_keys").fetchone()[0] == 1
        before = conn.execute("SELECT COUNT(*) FROM fills").fetchone()[0]
    finally:
        conn.close()

    with pytest.raises(sqlite3.IntegrityError):
        with database() as conn:
            conn.execute("INSERT INTO fills(order_id,symbol,side,quantity,price_paise,cost_basis_paise,realized_pnl_paise,occurred_at,data_source,is_mock) VALUES (999,'SAFE','BUY',1,100,100,0,'now','test',1)")

    conn = get_connection()
    try:
        assert conn.execute("SELECT COUNT(*) FROM fills").fetchone()[0] == before
    finally:
        conn.close()


def test_legacy_write_route_is_deprecated_and_read_only(client):
    from app.db.database import get_connection

    response = client.post("/paper/trades", json={
        "symbol": "TATAMOTORS", "side": "buy", "quantity": 1,
        "entry_price": 1, "confirm": True,
    })
    assert response.status_code == 410

    conn = get_connection()
    try:
        assert conn.execute("SELECT COUNT(*) FROM paper_trades").fetchone()[0] == 0
        assert conn.execute("SELECT COUNT(*) FROM orders").fetchone()[0] == 0
        assert conn.execute("SELECT COUNT(*) FROM fills").fetchone()[0] == 0
    finally:
        conn.close()


def test_reset_requires_confirmation_preserves_history_and_blocks_open_positions(client):
    buy = {
        "client_order_id": "ledger-reset-buy-1", "symbol": "TATAMOTORS",
        "side": "BUY", "quantity": 1, "confirm": True,
    }
    assert client.post("/api/v1/paper/orders", json=buy).status_code == 200
    assert client.post("/api/v1/paper/account/reset", json={"confirm": False}).status_code == 422
    blocked = client.post("/api/v1/paper/account/reset", json={"confirm": True})
    assert blocked.status_code == 422
    assert "close all open positions" in blocked.json()["message"]

    sell = {**buy, "client_order_id": "ledger-reset-sell-1", "side": "SELL"}
    assert client.post("/api/v1/paper/orders", json=sell).status_code == 200
    reset = client.post("/api/v1/paper/account/reset", json={"confirm": True})
    assert reset.status_code == 200
    assert reset.json()["history_preserved"] is True
    assert client.get("/api/v1/paper/account").json()["cash_paise"] == 100_000
    assert len(client.get("/api/v1/paper/trades").json()) == 2


def test_migration_preserves_legacy_data_and_imports_only_canonical_trades(tmp_path, monkeypatch):
    from app.db import database as db

    path = tmp_path / "legacy-v1.sqlite3"
    conn = sqlite3.connect(path)
    conn.executescript((Path(db.MIGRATIONS_DIR) / "001_initial.sql").read_text())
    conn.execute("INSERT INTO migrations(version, applied_at) VALUES (1, '2026-01-01T00:00:00+00:00')")
    conn.execute("INSERT INTO wallet(id, balance, currency, updated_at) VALUES (1, 14.8, 'INR', 'old')")
    conn.execute(
        """INSERT INTO paper_trades(
            symbol,side,quantity,entry_price,status,opened_at,created_at
        ) VALUES ('LEGACY','buy',1,12.0,'open','legacy-time','legacy-time')"""
    )
    conn.execute("INSERT INTO accounts(id,cash_paise,initial_capital_paise) VALUES (1,99000,100000)")
    conn.execute(
        """INSERT INTO trades(symbol,side,quantity,price_paise,occurred_at,data_source,is_mock)
           VALUES ('CANON','BUY',1,1000,'2026-01-01T00:00:00+00:00','mock',1)"""
    )
    conn.commit()
    legacy_wallet_before = conn.execute("SELECT * FROM wallet").fetchall()
    legacy_paper_before = conn.execute("SELECT * FROM paper_trades").fetchall()
    conn.close()

    monkeypatch.setattr(db, "DB_PATH", path)
    db.run_migrations()

    conn = sqlite3.connect(path)
    try:
        assert conn.execute("SELECT * FROM wallet").fetchall() == legacy_wallet_before
        assert conn.execute("SELECT * FROM paper_trades").fetchall() == legacy_paper_before
        assert conn.execute("SELECT cash_paise,initial_capital_paise FROM accounts WHERE id=1").fetchone() == (99000, 100000)
        assert conn.execute("SELECT COUNT(*) FROM trades").fetchone()[0] == 1
        assert conn.execute("SELECT COUNT(*) FROM fills").fetchone()[0] == 1
        assert conn.execute("SELECT COUNT(*) FROM orders WHERE source='legacy-trades'").fetchone()[0] == 1
        assert conn.execute("SELECT symbol,quantity,cost_basis_paise FROM positions").fetchone() == ('CANON', 1, 1000)
        backup = path.with_name(f"{path.name}.before-migration-v2.bak")
        assert backup.exists()
        backup_conn = sqlite3.connect(f"file:{backup}?mode=ro", uri=True)
        try:
            assert backup_conn.execute("PRAGMA integrity_check").fetchone()[0] == "ok"
            assert backup_conn.execute("SELECT COUNT(*) FROM paper_trades").fetchone()[0] == 1
        finally:
            backup_conn.close()
    finally:
        conn.close()

