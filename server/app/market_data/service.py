"""Market data service: persistence, staleness checks, mock refresh."""
from __future__ import annotations

import json
from concurrent.futures import ThreadPoolExecutor, TimeoutError
from datetime import datetime, timezone, timedelta
from threading import RLock
from typing import Optional

from ..core.config import QUOTE_STALE_SECONDS, NEWS_STALE_SECONDS
from ..core.timezone import IST, to_ist
from ..db.database import get_connection
from .models import Quote, OptionContract, NewsItem, Instrument, Candle, MarketStatus
from .cache import TTLCache
from .provider import (
    MockMarketDataProvider, MarketDataProvider, ProviderError, ProviderTimeout,
    ProviderUnavailable, SUPPORTED_INTERVALS,
)
from .mock_provider import mock_quotes, mock_options, mock_news

PROVIDER_MOCK = "mock"


class MarketDataService:
    """Provider-neutral quote/candle/search service with bounded caching and timeouts."""

    def __init__(self, provider: MarketDataProvider, quote_ttl: int = 5,
                 candle_ttl: int = 3600, timeout: float = 5.0, clock=None):
        self.provider = provider
        self.timeout = timeout
        self._executor = ThreadPoolExecutor(max_workers=4, thread_name_prefix="market-data")
        self._lock = RLock()
        self._quote_cache = TTLCache[Quote](quote_ttl, clock=clock or __import__("time").monotonic)
        self._candle_cache = TTLCache[list[Candle]](candle_ttl, clock=clock or __import__("time").monotonic)

    def _call(self, fn, *args):
        future = self._executor.submit(fn, *args)
        try:
            return future.result(timeout=self.timeout)
        except TimeoutError as exc:
            future.cancel()
            raise ProviderTimeout("Market data provider timed out") from exc
        except ProviderError:
            raise
        except Exception as exc:
            raise ProviderUnavailable("Market data provider is unavailable") from exc

    def get_instrument(self, exchange: str, symbol: str) -> Instrument | None:
        return self._call(self.provider.get_instrument, exchange, symbol)

    def search_instruments(self, query: str, limit: int = 20) -> list[Instrument]:
        return self._call(self.provider.search_instruments, query, limit)

    def get_quote(self, exchange: str, symbol: str) -> Quote:
        instrument = self.get_instrument(exchange, symbol)
        if instrument is None:
            raise ProviderUnavailable("Instrument was not found")
        key = (instrument.exchange, instrument.symbol)
        with self._lock:
            cached = self._quote_cache.get(key)
            if cached is not None:
                return self._with_age(cached, "available", None)
            previous = self._quote_cache.peek(key)
            try:
                quote = self._call(self.provider.get_quote, instrument)
                self._validate_quote(quote, instrument)
                self._quote_cache.set(key, quote)
                return self._with_age(quote, "available", None)
            except ProviderError as exc:
                if previous is not None:
                    return self._with_age(previous, "stale", "Provider failed; cached quote is stale")
                raise

    @staticmethod
    def _validate_quote(quote: Quote, instrument: Instrument) -> None:
        if quote.symbol != instrument.symbol or quote.exchange != instrument.exchange:
            raise ProviderUnavailable("Provider returned a mismatched instrument")
        if quote.price <= 0 or any(v is not None and v <= 0 for v in (quote.open, quote.high, quote.low)):
            raise ProviderUnavailable("Provider returned invalid quote prices")
        if quote.high is not None and quote.high < max(quote.price, quote.open or quote.price, quote.low or quote.price):
            raise ProviderUnavailable("Provider returned invalid quote high")
        if quote.low is not None and quote.low > min(quote.price, quote.open or quote.price, quote.high or quote.price):
            raise ProviderUnavailable("Provider returned invalid quote low")
        if quote.volume is not None and quote.volume < 0:
            raise ProviderUnavailable("Provider returned invalid quote volume")
        if not quote.provider or (quote.mock and quote.classification != "mock"):
            raise ProviderUnavailable("Provider returned invalid provenance")
        if quote.as_of.tzinfo is None or quote.as_of > datetime.now(timezone.utc):
            raise ProviderUnavailable("Provider returned an invalid quote timestamp")

    @staticmethod
    def _with_age(quote: Quote, status: str, error: str | None) -> Quote:
        as_of = quote.as_of if quote.as_of.tzinfo else quote.as_of.replace(tzinfo=timezone.utc)
        age = max(0, int((datetime.now(timezone.utc) - as_of.astimezone(timezone.utc)).total_seconds()))
        return quote.model_copy(update={"status": status, "staleness_seconds": age,
                                        "error": error, "classification": quote.classification or ("mock" if quote.mock else "live")})

    def get_candles(self, exchange: str, symbol: str, interval: str,
                    start: datetime | None = None, end: datetime | None = None,
                    limit: int = 500) -> list[Candle]:
        if interval not in SUPPORTED_INTERVALS:
            raise ValueError("unsupported candle interval")
        if not 1 <= limit <= 1000:
            raise ValueError("candle limit must be between 1 and 1000")
        if ((start and start.tzinfo is None) or (end and end.tzinfo is None)
                or (start and end and start > end)):
            raise ValueError("invalid candle time range")
        now = datetime.now(timezone.utc)
        if (start and start.astimezone(timezone.utc) > now) or (end and end.astimezone(timezone.utc) > now):
            raise ValueError("candle time range cannot extend into the future")
        if start:
            max_days = 31 if interval in {"1m", "5m", "15m", "1h"} else (3650 if interval == "1d" else 10950)
            if (now - start.astimezone(timezone.utc)).days > max_days:
                raise ValueError("requested candle range is too wide for this interval")
        instrument = self.get_instrument(exchange, symbol)
        if instrument is None:
            raise ProviderUnavailable("Instrument was not found")
        key = (instrument.exchange, instrument.symbol, interval, start.isoformat() if start else None,
               end.isoformat() if end else None, limit)
        with self._lock:
            cached = self._candle_cache.get(key)
            if cached is not None:
                return cached
            previous = self._candle_cache.peek(key)
            try:
                candles = self._call(self.provider.get_candles, instrument, interval, start, end, limit)
                candles = self._validate_candles(candles, instrument, interval, start, end, limit)
                self._candle_cache.set(key, candles)
                return candles
            except ProviderError as exc:
                if previous is not None:
                    return [c.model_copy(update={"is_stale": True, "error": "Provider failed; cached candle data may be stale"}) for c in previous]
                raise

    @staticmethod
    def _validate_candles(candles: list[Candle], instrument: Instrument, interval: str,
                          start: datetime | None, end: datetime | None, limit: int) -> list[Candle]:
        if len(candles) > limit * 2:
            raise ProviderUnavailable("Provider exceeded the candle result limit")
        seen: dict[datetime, Candle] = {}
        now = datetime.now(timezone.utc)
        for candle in candles:
            # Revalidate even if an adapter constructed the model using an
            # unsafe bypass such as model_copy(update=...).
            candle = Candle.model_validate(candle.model_dump())
            if (candle.symbol != instrument.symbol or candle.exchange != instrument.exchange
                    or candle.interval != interval or candle.timestamp.tzinfo is None):
                raise ProviderUnavailable("Provider returned mismatched candle data")
            stamp = candle.timestamp.astimezone(timezone.utc)
            if stamp > now + timedelta(seconds=5):
                raise ProviderUnavailable("Provider returned a future candle")
            if start and stamp < start.astimezone(timezone.utc):
                continue
            if end and stamp > end.astimezone(timezone.utc):
                continue
            # Last occurrence wins, deterministically, for duplicate candle timestamps.
            seen[stamp] = candle
        if len(seen) > limit:
            raise ProviderUnavailable("Provider exceeded the unique candle result limit")
        return [seen[t] for t in sorted(seen)]

    def get_market_status(self, exchange: str) -> MarketStatus:
        return self._call(self.provider.get_market_status, exchange)

    def invalidate(self, exchange: str | None = None, symbol: str | None = None) -> None:
        if exchange is None or symbol is None:
            self._quote_cache.invalidate()
            self._candle_cache.invalidate()
            return
        key = (exchange.upper(), symbol.upper())
        self._quote_cache.invalidate(key)
        self._candle_cache.invalidate_where(lambda cache_key: cache_key[:2] == key)


from ..core.config import settings as _settings
market_data = MarketDataService(
    MockMarketDataProvider(),
    quote_ttl=_settings.quote_cache_ttl_seconds,
    candle_ttl=_settings.candle_cache_ttl_seconds,
    timeout=_settings.market_data_timeout_seconds,
)


def provider_quote(symbol: str, exchange: str = "NSE") -> Optional[Quote]:
    instrument = market_data.get_instrument(exchange, symbol)
    return market_data.get_quote(exchange, symbol) if instrument else None


def _iso(dt: datetime) -> str:
    return dt.astimezone(timezone.utc).isoformat() if dt.tzinfo else dt.replace(tzinfo=IST).astimezone(timezone.utc).isoformat()


def refresh_mock_data() -> dict:
    conn = get_connection()
    try:
        now = datetime.now(IST)
        for q in mock_quotes():
            conn.execute(
                """INSERT INTO market_quotes(symbol, price, open, high, low, close, volume, provider, as_of, created_at)
                   VALUES (?,?,?,?,?,?,?,?,?,?)""",
                (q.symbol, q.price, q.open, q.high, q.low, q.close, q.volume, q.provider, _iso(q.as_of), _iso(now)),
            )
        for o in mock_options():
            conn.execute(
                """INSERT INTO options_chain(symbol, expiry, strike, option_type, bid, ask, last, iv, delta, gamma, theta, vega, oi, volume, provider, as_of, created_at)
                   VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)""",
                (o.symbol, o.expiry, o.strike, o.option_type, o.bid, o.ask, o.last, o.iv, o.delta, o.gamma, o.theta, o.vega, o.oi, o.volume, o.provider, _iso(o.as_of), _iso(now)),
            )
        for n in mock_news():
            conn.execute(
                """INSERT INTO news(title, source, url, published_at, summary, provider, created_at)
                   VALUES (?,?,?,?,?,?,?)""",
                (n.title, n.source, n.url, _iso(n.published_at) if n.published_at else None, n.summary, n.provider, _iso(now)),
            )
        conn.commit()
        return {"quotes": len(mock_quotes()), "options": len(mock_options()), "news": len(mock_news())}
    finally:
        conn.close()


def latest_quote(symbol: str) -> Optional[Quote]:
    # Prefer the selected provider for recognized instruments so quotes shown to
    # the user and used by risk/paper trading share one provenance and price.
    try:
        instrument = market_data.get_instrument("NSE", symbol)
    except ProviderError:
        return None
    if instrument is not None:
        try:
            return market_data.get_quote("NSE", symbol)
        except ProviderError:
            # A provider failure must not silently swap in an older SQLite quote.
            return None
    conn = get_connection()
    try:
        row = conn.execute(
            "SELECT * FROM market_quotes WHERE symbol=? ORDER BY created_at DESC LIMIT 1", (symbol,)
        ).fetchone()
        if not row:
            return None
        as_of = datetime.fromisoformat(row["as_of"])
        if as_of.tzinfo is None:
            as_of = as_of.replace(tzinfo=timezone.utc)
        result = Quote(
            symbol=row["symbol"], price=row["price"], open=row["open"], high=row["high"],
            low=row["low"], close=row["close"], volume=row["volume"], provider=row["provider"],
            as_of=as_of, mock=(row["provider"] == "mock"),
            classification=("mock" if row["provider"] == "mock" else "live"),
        )
        if is_stale(result):
            result = result.model_copy(update={"status": "stale", "error": "Stored quote is stale"})
        return result
    finally:
        conn.close()


def is_stale(quote: Quote, max_age_seconds: int = QUOTE_STALE_SECONDS) -> bool:
    if quote.status == "stale":
        return True
    now = datetime.now(timezone.utc)
    as_of = quote.as_of if quote.as_of.tzinfo else quote.as_of.replace(tzinfo=timezone.utc)
    age = (now - as_of).total_seconds()
    return age < 0 or age > max_age_seconds


def options_chain(symbol: str) -> list[OptionContract]:
    conn = get_connection()
    try:
        rows = conn.execute(
            "SELECT * FROM options_chain WHERE symbol=? ORDER BY created_at DESC, id DESC LIMIT 200", (symbol,)
        ).fetchall()
        # keep latest batch: filter by latest created_at
        if not rows:
            return []
        latest_created = rows[0]["created_at"]
        rows = [r for r in rows if r["created_at"] == latest_created]
        out = []
        for r in rows:
            as_of = datetime.fromisoformat(r["as_of"])
            if as_of.tzinfo is None:
                as_of = as_of.replace(tzinfo=timezone.utc)
            out.append(OptionContract(
                symbol=r["symbol"], expiry=r["expiry"], strike=r["strike"], option_type=r["option_type"],
                bid=r["bid"], ask=r["ask"], last=r["last"], iv=r["iv"], delta=r["delta"], gamma=r["gamma"],
                theta=r["theta"], vega=r["vega"], oi=r["oi"], volume=r["volume"], provider=r["provider"],
                as_of=as_of, mock=(r["provider"] == "mock"),
            ))
        return out
    finally:
        conn.close()


def recent_news(limit: int = 20) -> list[NewsItem]:
    conn = get_connection()
    try:
        rows = conn.execute(
            "SELECT * FROM news ORDER BY created_at DESC LIMIT ?", (limit,)
        ).fetchall()
        out = []
        for r in rows:
            pa = datetime.fromisoformat(r["published_at"]) if r["published_at"] else None
            if pa and pa.tzinfo is None:
                pa = pa.replace(tzinfo=timezone.utc)
            out.append(NewsItem(title=r["title"], source=r["source"], url=r["url"], published_at=pa, summary=r["summary"], provider=r["provider"], mock=(r["provider"] == "mock")))
        return out
    finally:
        conn.close()
