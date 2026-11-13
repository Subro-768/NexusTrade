"""FastAPI routers."""
from __future__ import annotations

from datetime import datetime
from typing import Optional

from fastapi import APIRouter, HTTPException, Path, Query

from ..core.resource_manager import resource_manager
from ..core.config import ResourceMode
from ..market_data import service as market_service
from ..market_data.models import Quote
from ..paper_trading import service as paper_service
from ..risk.engine import validate_trade_idea, TradeIdea
from ..research import service as research_service
from ..alerts import service as alerts_service
from ..sync import service as sync_service
from ..scheduler import service as scheduler_service
from .schemas import (
    ModeRequest, OpenTradeRequest, CloseTradeRequest, ValidateIdeaRequest,
    SyncEventRequest, AlertCreateRequest,
)

health_router = APIRouter()


@health_router.get("/health")
def health():
    return {"status": "ok", "service": "nexustrade-api", "paper_trading_only": True}


market_router = APIRouter(prefix="/market", tags=["market"])


@market_router.post("/refresh-mock")
def refresh_mock():
    return market_service.refresh_mock_data()


@market_router.get("/quotes/{symbol}")
def get_quote(symbol: str = Path(min_length=1, max_length=32, pattern=r"^[A-Za-z0-9._ -]+$")):
    q = market_service.latest_quote(symbol)
    if q is None:
        raise HTTPException(404, "no quote")
    return q.model_dump()


@market_router.get("/quotes")
def list_quotes():
    # return latest per known symbols by reading db
    from ..db.database import get_connection
    conn = get_connection()
    try:
        rows = conn.execute("SELECT DISTINCT symbol FROM market_quotes").fetchall()
        syms = [r["symbol"] for r in rows]
    finally:
        conn.close()
    out = []
    for s in syms:
        q = market_service.latest_quote(s)
        if q:
            out.append(q.model_dump())
    return out


@market_router.get("/options/{symbol}")
def get_options(symbol: str = Path(min_length=1, max_length=32, pattern=r"^[A-Za-z0-9._ -]+$")):
    return [o.model_dump() for o in market_service.options_chain(symbol)]


@market_router.get("/news")
def get_news(limit: int = Query(default=20, ge=1, le=100)):
    return [n.model_dump() for n in market_service.recent_news(limit)]


paper_router = APIRouter(prefix="/paper", tags=["paper"])


@paper_router.get("/wallet")
def wallet():
    return {"balance": paper_service.get_wallet_balance(), "currency": "INR", "simulated": True, "deprecated": True, "read_only": True}


@paper_router.get("/trades")
def trades(status: Optional[str] = Query(default=None, max_length=16, pattern=r"^[A-Za-z_-]+$")):
    return paper_service.list_trades(status)


@paper_router.post("/trades")
def open_trade(req: OpenTradeRequest):
    raise HTTPException(410, "legacy ledger is read-only; submit reviewed orders to /api/v1/paper/orders")


@paper_router.post("/trades/{trade_id}/close")
def close_trade(req: CloseTradeRequest, trade_id: int = Path(gt=0)):
    raise HTTPException(410, "legacy ledger is read-only; submit a reviewed canonical SELL order")


@paper_router.get("/pnl")
def pnl():
    return {**paper_service.simulated_pnl_summary(), "deprecated": True, "read_only": True}


risk_router = APIRouter(prefix="/risk", tags=["risk"])


@risk_router.post("/validate")
def validate(req: ValidateIdeaRequest):
    idea = TradeIdea(
        symbol=req.symbol, side=req.side, quantity=req.quantity,
        entry_premium=req.entry_premium, stop=req.stop, target=req.target,
        instrument=req.instrument, expiry=req.expiry, strike=req.strike, option_type=req.option_type,
    )
    data_as_of = None
    if req.data_as_of:
        try:
            data_as_of = datetime.fromisoformat(req.data_as_of)
        except ValueError:
            raise HTTPException(400, "invalid data_as_of")
    from ..paper_trading.engine import get_account_cash_paise
    vr = validate_trade_idea(idea, get_account_cash_paise() / 100.0, data_as_of=data_as_of)
    return vr.to_dict()


research_router = APIRouter(prefix="/research", tags=["research"])


@research_router.get("/analyze/{symbol}")
def analyze(symbol: str = Path(min_length=1, max_length=32, pattern=r"^[A-Za-z0-9._ -]+$")):
    return research_service.analyze(symbol)


alerts_router = APIRouter(prefix="/alerts", tags=["alerts"])


@alerts_router.post("")
def create_alert(req: AlertCreateRequest):
    return alerts_service.create_alert(
        alert_type=req.alert_type, title=req.title, body=req.body,
        instrument=req.instrument, data_freshness=req.data_freshness, risk_info=req.risk_info,
    )


@alerts_router.get("")
def list_alerts(status: Optional[str] = Query(default=None, max_length=32, pattern=r"^[A-Za-z0-9_-]+$"),
                limit: int = Query(default=50, ge=1, le=200)):
    return alerts_service.list_alerts(status, limit)


@alerts_router.post("/{alert_id}/status")
def update_status(alert_id: int = Path(gt=0), status: str = Query(min_length=1, max_length=32, pattern=r"^[A-Za-z0-9_-]+$")):
    ok = alerts_service.update_alert_status(alert_id, status)
    if not ok:
        raise HTTPException(404, "alert not found")
    return {"ok": True}


sync_router = APIRouter(prefix="/sync", tags=["sync"])


@sync_router.post("/events")
def ingest_event(req: SyncEventRequest):
    return sync_service.ingest_event(req.event_id, req.device, req.payload)


@sync_router.get("/events")
def list_events(limit: int = Query(default=50, ge=1, le=200)):
    return sync_service.list_events(limit)


scheduler_router = APIRouter(prefix="/scheduler", tags=["scheduler"])


@scheduler_router.get("/status")
def status():
    return scheduler_service.scheduler_status()


@scheduler_router.post("/mode")
def set_mode(req: ModeRequest):
    mode = req.mode.lower()
    if mode not in ("off", "hybrid", "dedicated"):
        raise HTTPException(400, "invalid mode")
    resource_manager.set_mode(mode)  # type: ignore[arg-type]
    return {"mode": resource_manager.mode}


@scheduler_router.post("/stop")
def stop():
    resource_manager.request_stop()
    resource_manager.unload_ai()
    return {"stopped": True}


@scheduler_router.post("/ai/load")
def load_ai():
    ok = resource_manager.load_ai()
    return {"loaded": ok}


@scheduler_router.get("/ai/status")
def ai_status():
    return {"loaded": resource_manager.ai_loaded(), "enabled": __import__("os").getenv("NEXUSTRADE_AI_ENABLED", "false")}
