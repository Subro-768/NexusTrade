from __future__ import annotations

from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone
from threading import Lock
from time import sleep

import pytest
from pydantic import ValidationError

from app.market_data.models import Candle, Instrument, Quote
from app.market_data.provider import (
    MockMarketDataProvider, ProviderTimeout, ProviderUnavailable, UnsupportedCapability,
)
from app.market_data.service import MarketDataService, is_stale


class FakeClock:
    def __init__(self):
        self.value = 0.0

    def __call__(self):
        return self.value


class CountingProvider(MockMarketDataProvider):
    def __init__(self):
        self.quote_calls = 0
        self.fail = False
        self.delay = 0
        self.candle_calls = 0
        self.fail_candles = False
        self.guard = Lock()

    def get_quote(self, instrument):
        with self.guard:
            self.quote_calls += 1
        if self.delay:
            sleep(self.delay)
        if self.fail:
            raise ProviderUnavailable("fixture provider failure")
        return super().get_quote(instrument)

    def get_candles(self, instrument, interval, start, end, limit):
        self.candle_calls += 1
        if self.fail_candles:
            raise ProviderUnavailable("fixture candle failure")
        return super().get_candles(instrument, interval, start, end, limit)


def service(provider=None, clock=None, ttl=5, timeout=1):
    return MarketDataService(provider or MockMarketDataProvider(), quote_ttl=ttl,
                             candle_ttl=60, timeout=timeout, clock=clock)


def test_mock_quotes_are_deterministic_labeled_and_exchange_scoped():
    provider = MockMarketDataProvider()
    nse = provider.get_instrument("NSE", "RELIANCE")
    bse = provider.get_instrument("BSE", "RELIANCE")
    assert nse and bse and nse != bse
    assert nse.provider_symbol != bse.provider_symbol
    q1 = provider.get_quote(nse)
    q2 = provider.get_quote(nse)
    assert q1.price == q2.price
    assert q1.provider == "deterministic-mock" and q1.mock and q1.classification == "mock"
    assert q1.as_of.tzinfo is not None
    assert provider.get_instrument("BSE", "NIFTY 50") is None


def test_instrument_search_and_unsupported_market_status():
    provider = MockMarketDataProvider()
    assert {i.exchange for i in provider.search_instruments("Reliance")} == {"NSE", "BSE"}
    with pytest.raises(UnsupportedCapability):
        provider.get_market_status("BSE")


def test_quote_cache_hit_expiry_and_explicit_stale_data_on_failure():
    clock = FakeClock()
    provider = CountingProvider()
    market = service(provider, clock)
    fresh = market.get_quote("NSE", "RELIANCE")
    assert fresh.status == "available" and fresh.staleness_seconds is not None
    assert market.get_quote("NSE", "RELIANCE").price == fresh.price
    assert provider.quote_calls == 1
    clock.value = 6
    provider.fail = True
    stale = market.get_quote("NSE", "RELIANCE")
    assert stale.status == "stale" and stale.error
    assert is_stale(stale)
    assert stale.as_of == fresh.as_of
    assert provider.quote_calls == 2


def test_quote_request_deduplication_and_provider_switching():
    first = CountingProvider()
    first.delay = 0.03
    market = service(first)
    with ThreadPoolExecutor(max_workers=8) as pool:
        results = list(pool.map(lambda _: market.get_quote("NSE", "RELIANCE"), range(8)))
    assert first.quote_calls == 1
    assert {q.provider for q in results} == {"deterministic-mock"}
    second = CountingProvider()
    market.provider = second
    market.invalidate()
    assert market.get_quote("NSE", "RELIANCE").provider == "deterministic-mock"
    assert second.quote_calls == 1


def test_provider_timeout_is_bounded_and_reported():
    provider = CountingProvider()
    provider.delay = 0.05
    market = service(provider, timeout=0.005)
    with pytest.raises(ProviderTimeout):
        market.get_quote("NSE", "RELIANCE")


def test_invalid_provider_quote_is_rejected():
    class InvalidProvider(CountingProvider):
        def get_quote(self, instrument):
            good = super().get_quote(instrument)
            return good.model_copy(update={"symbol": "WRONG"})

    with pytest.raises(ProviderUnavailable):
        service(InvalidProvider()).get_quote("NSE", "RELIANCE")

    class InvalidPriceProvider(CountingProvider):
        def get_quote(self, instrument):
            good = super().get_quote(instrument)
            return good.model_copy(update={"price": -1})

    with pytest.raises(ProviderUnavailable):
        service(InvalidPriceProvider()).get_quote("NSE", "RELIANCE")


def test_candle_validation_duplicate_ordering_and_range_limits():
    market = service()
    values = market.get_candles("NSE", "RELIANCE", "5m", limit=12)
    assert len(values) == 12
    assert values == sorted(values, key=lambda candle: candle.timestamp)
    assert all(c.classification == "mock" and c.provider == "deterministic-mock" for c in values)
    start, end = values[3].timestamp, values[8].timestamp
    ranged = market.get_candles("NSE", "RELIANCE", "5m", start, end, 100)
    assert all(start <= c.timestamp <= end for c in ranged)
    assert len(market.get_candles("NSE", "RELIANCE", "1d", limit=10)) == 10

    now = datetime.now(timezone.utc)
    common = dict(symbol="RELIANCE", exchange="NSE", interval="1m", timestamp=now,
                  open=10, high=12, low=9, close=11, volume=0,
                  currency="INR", provider="fixture", classification="mock")
    with pytest.raises(ValidationError):
        Candle(**{**common, "high": 10})
    with pytest.raises(ValidationError):
        Candle(**{**common, "volume": -1})
    with pytest.raises(ValidationError):
        Candle(**{**common, "timestamp": now + timedelta(minutes=1)})
    with pytest.raises(ValidationError):
        Candle(**{**common, "timestamp": now.replace(tzinfo=None)})


def test_duplicate_candles_resolve_last_provider_record_and_cache_stale_failure():
    clock = FakeClock()

    class DuplicateProvider(CountingProvider):
        def get_candles(self, instrument, interval, start, end, limit):
            values = super().get_candles(instrument, interval, start, end, limit)
            if values:
                values.append(values[-1].model_copy(update={"close": values[-1].close + 1}))
            return values

    provider = DuplicateProvider()
    market = service(provider, clock=clock)
    result = market.get_candles("NSE", "RELIANCE", "1d", limit=3)
    assert len(result) == 3
    clock.value = 61
    provider.fail_candles = True
    stale = market.get_candles("NSE", "RELIANCE", "1d", limit=3)
    assert all(item.is_stale and item.error for item in stale)
    assert len({item.timestamp for item in result}) == len(result)
    assert stale[-1].close == result[-1].close


def test_candle_time_range_is_bounded_and_future_dates_rejected():
    market = service()
    future = datetime.now(timezone.utc) + timedelta(days=1)
    with pytest.raises(ValueError, match="future"):
        market.get_candles("NSE", "RELIANCE", "1d", start=future, end=future)
    with pytest.raises(ValueError, match="too wide"):
        market.get_candles("NSE", "RELIANCE", "5m", start=datetime.now(timezone.utc) - timedelta(days=32))


def test_api_quote_contract_exposes_identity_and_provenance(client):
    response = client.get("/api/v1/market/quote/NSE/RELIANCE")
    assert response.status_code == 200
    body = response.json()
    assert body["symbol"] == "RELIANCE" and body["exchange"] == "NSE"
    assert body["currency"] == "INR" and body["provider"] == "deterministic-mock"
    assert body["classification"] == "mock" and body["status"] == "available"
    assert body["is_mock"] is True and datetime.fromisoformat(body["updated_at"]).tzinfo
    assert client.get("/api/v1/market/quote/BSE/RELIANCE").json()["exchange"] == "BSE"
    assert client.get("/api/v1/market/quote/BSE/NIFTY%2050").status_code == 404


def test_api_candles_search_status_and_bounds(client):
    candles = client.get("/api/v1/market/candles/NSE/RELIANCE?interval=15m&limit=20")
    assert candles.status_code == 200 and len(candles.json()) == 20
    body = candles.json()[0]
    assert body["provider"] == "deterministic-mock" and body["classification"] == "mock"
    assert client.get("/api/v1/market/candles/NSE/RELIANCE?interval=2m").status_code == 422
    assert client.get("/api/v1/market/candles/NSE/RELIANCE?limit=1001").status_code == 422
    assert client.get("/api/v1/market/instruments/search?q=reliance").json()[0]["exchange"] == "NSE"
    assert client.get("/api/v1/market/status/NSE").json()["classification"] == "mock"
    assert client.get("/api/v1/market/status/BSE").status_code == 501
    invalidation = client.post("/api/v1/market/cache/invalidate")
    assert invalidation.json() == {"invalidated": True, "scope": "in-memory market-data cache"}
    assert client.get("/api/v1/market/quote/NSE/NOTREAL").status_code == 404

