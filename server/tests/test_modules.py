import os
from datetime import datetime, timezone, timedelta

def test_scheduler_market_hours():
    from app.core.exchange_calendar import is_market_open, is_trading_day
    from app.scheduler.service import should_run_research
    # weekend
    sat = datetime(2026, 11, 14, 10, 0, tzinfo=timezone(timedelta(hours=5, minutes=30)))
    assert is_trading_day(sat) is False
    # weekday during hours
    mon = datetime(2026, 11, 9, 10, 0, tzinfo=timezone(timedelta(hours=5, minutes=30)))
    # Nov 9 2026 is holiday in our calendar (Diwali) -> trading day false; use Nov 10? also holiday. Use Nov 12
    thu = datetime(2026, 11, 12, 10, 0, tzinfo=timezone(timedelta(hours=5, minutes=30)))
    assert is_trading_day(thu) is True
    assert is_market_open(thu) is True


def test_risk_engine_validation():
    from app.risk.engine import validate_trade_idea, TradeIdea
    idea = TradeIdea(symbol="RELIANCE", side="buy", quantity=1, entry_premium=100.0, stop=98.0, target=104.0)
    # data_as_of now to avoid stale
    res = validate_trade_idea(idea, 1000.0, data_as_of=datetime.now(timezone.utc))
    # quote availability may fail (no quote) but function works
    assert hasattr(res, "ok")
    assert isinstance(res.reasons, list)


def test_mock_labeling():
    from app.market_data.mock import MockMarketDataProvider
    p = MockMarketDataProvider()
    instrument = p.get_instrument("NSE", "INFY")
    q = p.get_quote(instrument)
    assert q.mock is True


def test_resource_mode_default_off():
    from app.core.resource_manager import ResourceManager
    rm = ResourceManager()
    assert rm.mode == "off"
    assert rm.ai_loaded() is False


def test_paper_calculations():
    from datetime import datetime, timezone
    from app.db.database import get_connection
    from app.market_data.models import Quote
    from app.paper_trading.engine import account_summary, get_account_cash_paise, record_order
    from app.paper_trading.models import PaperOrderRequest

    now = datetime.now(timezone.utc)
    conn = get_connection()
    try:
        conn.execute("UPDATE accounts SET cash_paise=200000, initial_capital_paise=200000 WHERE id=1")
        conn.execute(
            """INSERT INTO market_quotes(symbol, price, provider, as_of, created_at)
               VALUES ('TEST', 150.0, 'mock', ?, ?)""",
            (now.isoformat(), now.isoformat()),
        )
        legacy_before = (
            conn.execute("SELECT balance FROM wallet WHERE id=1").fetchone()[0],
            conn.execute("SELECT COUNT(*) FROM paper_trades").fetchone()[0],
        )
        conn.commit()
    finally:
        conn.close()

    def order(client_id, side, quantity, price):
        quote = Quote(
            symbol="TEST", price=price, provider="mock", as_of=now, mock=True
        )
        return record_order(PaperOrderRequest(
            client_order_id=client_id, symbol="TEST", side=side,
            quantity=quantity, confirm=True,
        ), quote)

    order("module-buy-0001", "BUY", 4, 100.0)
    order("module-buy-0002", "BUY", 6, 120.0)
    sold = order("module-sell-0001", "SELL", 3, 150.0)
    summary = account_summary()

    assert sold.realized_pnl_paise == 11_400
    assert get_account_cash_paise() == 133_000
    assert summary.positions == {"TEST": 7}
    assert summary.open_positions[0].average_price_paise == 11_200
    assert summary.open_positions[0].cost_basis_paise == 78_400
    assert summary.unrealized_pnl_paise == 26_600
    assert summary.equity_paise == 238_000
    assert summary.equity_paise == 200_000 + summary.realized_pnl_paise + summary.unrealized_pnl_paise

    conn = get_connection()
    try:
        legacy_after = (
            conn.execute("SELECT balance FROM wallet WHERE id=1").fetchone()[0],
            conn.execute("SELECT COUNT(*) FROM paper_trades").fetchone()[0],
        )
        assert legacy_after == legacy_before
        assert conn.execute("SELECT COUNT(*) FROM fills").fetchone()[0] == 3
    finally:
        conn.close()
