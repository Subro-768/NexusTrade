"""Provider-neutral market data contract and deterministic development provider."""
from __future__ import annotations

import hashlib
from datetime import date, datetime, timedelta, timezone
from typing import Protocol

from ..core.exchange_calendar import is_market_open, is_trading_day
from ..core.timezone import IST
from .models import Candle, Instrument, MarketStatus, Quote


class ProviderError(RuntimeError):
    """A provider failed without exposing its internal response or credentials."""


class ProviderUnavailable(ProviderError):
    pass


class ProviderTimeout(ProviderError):
    pass


class UnsupportedCapability(ProviderError):
    pass


class MarketDataProvider(Protocol):
    name: str
    classification: str

    def get_quote(self, instrument: Instrument) -> Quote: ...
    def get_candles(self, instrument: Instrument, interval: str, start: datetime | None,
                    end: datetime | None, limit: int) -> list[Candle]: ...
    def search_instruments(self, query: str, limit: int) -> list[Instrument]: ...
    def get_instrument(self, exchange: str, symbol: str) -> Instrument | None: ...
    def get_market_status(self, exchange: str) -> MarketStatus: ...


_INSTRUMENTS = (
    Instrument(symbol="RELIANCE", name="Reliance Industries", exchange="NSE", instrument_type="EQUITY", provider_symbol="RELIANCE"),
    Instrument(symbol="RELIANCE", name="Reliance Industries", exchange="BSE", instrument_type="EQUITY", provider_symbol="500325"),
    Instrument(symbol="TCS", name="Tata Consultancy Services", exchange="NSE", instrument_type="EQUITY", provider_symbol="TCS"),
    Instrument(symbol="TCS", name="Tata Consultancy Services", exchange="BSE", instrument_type="EQUITY", provider_symbol="532540"),
    Instrument(symbol="INFY", name="Infosys", exchange="NSE", instrument_type="EQUITY", provider_symbol="INFY"),
    Instrument(symbol="INFY", name="Infosys", exchange="BSE", instrument_type="EQUITY", provider_symbol="500209"),
    Instrument(symbol="TATAMOTORS", name="Tata Motors", exchange="NSE", instrument_type="EQUITY", provider_symbol="TATAMOTORS"),
    Instrument(symbol="HDFCBANK", name="HDFC Bank", exchange="NSE", instrument_type="EQUITY", provider_symbol="HDFCBANK"),
    Instrument(symbol="ICICIBANK", name="ICICI Bank", exchange="NSE", instrument_type="EQUITY", provider_symbol="ICICIBANK"),
    Instrument(symbol="BHARTIARTL", name="Bharti Airtel", exchange="NSE", instrument_type="EQUITY", provider_symbol="BHARTIARTL"),
    Instrument(symbol="FINNIFTY", name="NIFTY Financial Services", exchange="NSE", instrument_type="INDEX", provider_symbol="NIFTY FIN SERVICE"),
    Instrument(symbol="NIFTY 50", name="NIFTY 50", exchange="NSE", instrument_type="INDEX", provider_symbol="NIFTY 50"),
    Instrument(symbol="BANKNIFTY", name="NIFTY Bank", exchange="NSE", instrument_type="INDEX", provider_symbol="NIFTY BANK"),
    Instrument(symbol="SENSEX", name="S&P BSE SENSEX", exchange="BSE", instrument_type="INDEX", provider_symbol="SENSEX"),
)
_PRICES = {
    "RELIANCE": (2925.40, 2900.0, 2940.0, 2895.0, 2918.0, 1250000),
    "TCS": (3842.10, 3820.0, 3860.0, 3810.0, 3830.0, 420000),
    "INFY": (1580.75, 1570.0, 1595.0, 1565.0, 1575.0, 980000),
    "TATAMOTORS": (985.20, 975.0, 995.0, 970.0, 980.0, 320000),
    "HDFCBANK": (1620.30, 1610.0, 1635.0, 1605.0, 1615.0, 540000),
    "ICICIBANK": (1280.0, 1270.0, 1290.0, 1265.0, 1275.0, 400000),
    "BHARTIARTL": (1750.0, 1735.0, 1760.0, 1725.0, 1740.0, 250000),
    "FINNIFTY": (23610.80, 23550.0, 23680.0, 23520.4, 23560.1, 0),
    "NIFTY 50": (24560.25, 24480.0, 24620.0, 24450.0, 24500.0, 0),
    "BANKNIFTY": (52140.50, 51900.0, 52300.0, 51850.0, 52000.0, 0),
    "SENSEX": (80400.0, 80100.0, 80600.0, 79900.0, 80250.0, 0),
}
_INTERVAL_SECONDS = {"1m": 60, "5m": 300, "15m": 900, "1h": 3600, "1d": 86400, "1w": 604800}


class MockMarketDataProvider:
    """Fixed illustrative values with explicit mock provenance; never live data."""

    name = "deterministic-mock"
    classification = "mock"

    def get_instrument(self, exchange: str, symbol: str) -> Instrument | None:
        exchange, symbol = exchange.upper(), symbol.strip().upper()
        return next((i for i in _INSTRUMENTS if i.exchange == exchange and i.symbol == symbol), None)

    def search_instruments(self, query: str, limit: int = 20) -> list[Instrument]:
        term = query.strip().casefold()
        values = [i for i in _INSTRUMENTS if not term or term in i.symbol.casefold() or term in i.name.casefold()]
        return values[:limit]

    def get_quote(self, instrument: Instrument) -> Quote:
        try:
            price, open_, high, low, previous, volume = _PRICES[instrument.symbol]
        except KeyError as exc:
            raise ProviderUnavailable("No mock quote is configured for this instrument") from exc
        return Quote(
            symbol=instrument.symbol, exchange=instrument.exchange, name=instrument.name,
            instrument_type=instrument.instrument_type, currency=instrument.currency,
            price=price, open=open_, high=high, low=low, close=previous,
            previous_close=previous, volume=volume, provider=self.name,
            as_of=datetime.now(timezone.utc), mock=True, classification="mock",
            status="available", staleness_seconds=0,
        )

    def get_candles(self, instrument: Instrument, interval: str, start: datetime | None,
                    end: datetime | None, limit: int) -> list[Candle]:
        seconds = _INTERVAL_SECONDS[interval]
        now = datetime.now(timezone.utc)
        end_utc = (end.astimezone(timezone.utc) if end else now)
        if end_utc > now:
            raise ValueError("end timestamp cannot be in the future")
        start_utc = start.astimezone(timezone.utc) if start else None
        end_slot = int(end_utc.timestamp()) // seconds * seconds
        base = _PRICES[instrument.symbol][0]
        seed = int(hashlib.sha256(f"{instrument.exchange}:{instrument.symbol}:{interval}".encode()).hexdigest()[:8], 16)
        out: list[Candle] = []
        cursor = end_slot
        lower_bound = start_utc.timestamp() if start_utc else None
        for index in range(limit):
            stamp = datetime.fromtimestamp(cursor, timezone.utc)
            if lower_bound is not None and stamp.timestamp() < lower_bound:
                break
            wave = ((seed + index * 37) % 101 - 50) / 5000
            close = round(base * (1 + wave), 2)
            open_ = round(close * (1 + (((seed // 11 + index * 13) % 21) - 10) / 10000), 2)
            high = round(max(open_, close) * 1.003, 2)
            low = round(min(open_, close) * 0.997, 2)
            out.append(Candle(
                symbol=instrument.symbol, exchange=instrument.exchange, interval=interval,
                timestamp=stamp, open=open_, high=high, low=low, close=close,
                volume=0 if instrument.instrument_type == "INDEX" else (seed + index * 7919) % 500000,
                currency=instrument.currency, provider=self.name, classification="mock",
            ))
            cursor -= seconds
        out.reverse()
        return out

    def get_market_status(self, exchange: str) -> MarketStatus:
        exchange = exchange.upper()
        if exchange != "NSE":
            raise UnsupportedCapability("Mock market calendar is currently supported for NSE only")
        now = datetime.now(IST)
        day = is_trading_day(now)
        if now.weekday() >= 5:
            session = "CLOSED"
        elif not day:
            session = "HOLIDAY"
        elif is_market_open(now):
            session = "OPEN"
        elif 540 <= now.hour * 60 + now.minute < 555:
            session = "PRE_MARKET"
        elif 930 < now.hour * 60 + now.minute <= 960:
            session = "POST_MARKET"
        else:
            session = "CLOSED"
        return MarketStatus(
            exchange="NSE", session=session, as_of=now, provider=self.name,
            classification="mock", is_trading_day=day,
        )


SUPPORTED_INTERVALS = tuple(_INTERVAL_SECONDS)

