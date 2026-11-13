"""Versioned HTTP contract for the desktop shell."""
from datetime import datetime
from fastapi import APIRouter, HTTPException, Path, Query

from app.market_data import service as market_service
from app.paper_trading.engine import account_summary, preview_order, record_order, reset_account, trade_history
from app.paper_trading.models import (
    AccountSummary, ApiError, OpenPosition, PaperOrderPreview, PaperOrderPreviewRequest,
    PaperOrderRequest, QuoteResponse, ResetAccountRequest, ResetAccountResponse, TradeRecord,
)
from app.market_data.models import Candle
from app.market_data.provider import ProviderError, UnsupportedCapability, SUPPORTED_INTERVALS
from app.risk.engine import RiskError

router = APIRouter()


def _quote(symbol: str):
    quote = market_service.latest_quote(symbol)
    if quote is None:
        raise HTTPException(status_code=404, detail="No quote available; data is insufficient")
    return quote


def _quote_response(quote):
    return {
        "symbol": quote.symbol,
        "price_paise": round(quote.price * 100),
        "provider": quote.provider,
        "is_mock": quote.mock,
        "updated_at": quote.as_of,
        "is_stale": market_service.is_stale(quote) or quote.status == "stale",
        "exchange": quote.exchange,
        "name": quote.name,
        "instrument_type": quote.instrument_type,
        "currency": quote.currency,
        "open": quote.open,
        "high": quote.high,
        "low": quote.low,
        "previous_close": quote.previous_close or quote.close,
        "volume": quote.volume,
        "status": quote.status,
        "classification": quote.classification,
        "staleness_seconds": quote.staleness_seconds,
        "error": quote.error,
    }


@router.get("/api/v1/market/quote/{symbol}", response_model=QuoteResponse, responses={404: {"model": ApiError}})
def get_quote(symbol: str = Path(min_length=1, max_length=32, pattern=r"^[A-Za-z0-9._ -]+$")):
    quote = _quote(symbol)
    return _quote_response(quote)


@router.get("/api/v1/market/quote/{exchange}/{symbol}", response_model=QuoteResponse)
def get_exchange_quote(
    exchange: str = Path(pattern=r"^(NSE|BSE)$"),
    symbol: str = Path(min_length=1, max_length=32, pattern=r"^[A-Za-z0-9._ -]+$"),
):
    try:
        quote = market_service.market_data.get_quote(exchange, symbol)
    except ProviderError as exc:
        raise HTTPException(status_code=404 if "not found" in str(exc).lower() else 503,
                            detail="Quote unavailable from the configured provider") from exc
    return _quote_response(quote)


@router.get("/api/v1/market/instruments/search")
def search_instruments(q: str = Query(default="", max_length=80), limit: int = Query(default=20, ge=1, le=100)):
    return [item.model_dump(mode="json") for item in market_service.market_data.search_instruments(q, limit)]


@router.get("/api/v1/market/instruments/{exchange}/{symbol}")
def get_instrument(exchange: str = Path(pattern=r"^(NSE|BSE)$"),
                   symbol: str = Path(min_length=1, max_length=32, pattern=r"^[A-Za-z0-9._ -]+$")):
    instrument = market_service.market_data.get_instrument(exchange, symbol)
    if instrument is None:
        raise HTTPException(404, "Instrument unavailable")
    return instrument.model_dump(mode="json")


@router.get("/api/v1/market/candles/{exchange}/{symbol}", response_model=list[Candle])
def get_candles(
    exchange: str = Path(pattern=r"^(NSE|BSE)$"),
    symbol: str = Path(min_length=1, max_length=32, pattern=r"^[A-Za-z0-9._ -]+$"),
    interval: str = Query(default="1d", pattern=r"^(1m|5m|15m|1h|1d|1w)$"),
    start: datetime | None = Query(default=None),
    end: datetime | None = Query(default=None),
    limit: int = Query(default=500, ge=1, le=1000),
):
    if (start and start.tzinfo is None) or (end and end.tzinfo is None):
        raise HTTPException(422, "start and end must include a timezone")
    if start and end and start > end:
        raise HTTPException(422, "start must not be after end")
    try:
        return [c.model_dump(mode="json") for c in market_service.market_data.get_candles(exchange, symbol, interval, start, end, limit)]
    except ValueError as exc:
        raise HTTPException(422, "Unsupported candle request") from exc
    except ProviderError as exc:
        raise HTTPException(404 if "not found" in str(exc).lower() else 503,
                            "Historical data unavailable from the configured provider") from exc


@router.get("/api/v1/market/status/{exchange}")
def get_market_status(exchange: str = Path(pattern=r"^(NSE|BSE)$")):
    try:
        return market_service.market_data.get_market_status(exchange).model_dump(mode="json")
    except UnsupportedCapability as exc:
        raise HTTPException(501, "Market status is not supported for this exchange by the configured provider") from exc
    except ProviderError as exc:
        raise HTTPException(503, "Market status unavailable from the configured provider") from exc


@router.post("/api/v1/market/cache/invalidate")
def invalidate_market_cache():
    market_service.market_data.invalidate()
    return {"invalidated": True, "scope": "in-memory market-data cache"}


@router.post("/api/v1/paper/orders/preview", response_model=PaperOrderPreview, responses={422: {"model": ApiError}})
def preview_paper_order(order: PaperOrderPreviewRequest):
    symbol = order.symbol.strip().upper()
    try:
        return preview_order(order.model_copy(update={"symbol": symbol}), _quote(symbol))
    except RiskError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc


@router.post("/api/v1/paper/orders", response_model=TradeRecord, status_code=200,
             responses={409: {"model": ApiError}, 422: {"model": ApiError}, 500: {"model": ApiError}})
def create_order(order: PaperOrderRequest):
    symbol = order.symbol.strip().upper()
    try:
        quote = _quote(symbol)
        fill = record_order(order.model_copy(update={"symbol": symbol}), quote)
    except RiskError as exc:
        code = 409 if "client_order_id" in str(exc) else 422
        if code == 422:
            raise HTTPException(status_code=code, detail=f"risk rejected: {exc}") from exc
        raise HTTPException(status_code=code, detail=str(exc)) from exc
    return fill.model_dump(mode="json")


@router.get("/api/v1/paper/trades", response_model=list[TradeRecord])
def get_trades():
    return [fill.model_dump(mode="json") for fill in trade_history()]


@router.get("/api/v1/paper/account", response_model=AccountSummary)
def get_account():
    return account_summary().model_dump(mode="json")


@router.get("/api/v1/paper/positions", response_model=list[OpenPosition])
def get_positions():
    return [position.model_dump(mode="json") for position in account_summary().open_positions]


@router.post("/api/v1/paper/account/reset", response_model=ResetAccountResponse,
             responses={422: {"model": ApiError}, 500: {"model": ApiError}})
def reset_paper_account(body: ResetAccountRequest):
    try:
        return reset_account(confirm=body.confirm)
    except RiskError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
