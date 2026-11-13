"""Legacy SQLite seed fixtures for options/news and the deprecated refresh route.

Quotes for application services now come from ``provider.MockMarketDataProvider``.
This module remains only to preserve the old explicit mock-refresh endpoint and
its isolated test fixtures.
"""
from __future__ import annotations

from datetime import datetime, timezone

from ..core.timezone import IST
from .models import Quote, OptionContract, NewsItem

PROVIDER = "mock"


def _now() -> datetime:
    return datetime.now(IST)


def mock_quotes() -> list[Quote]:
    now = _now()
    return [
        Quote(symbol="RELIANCE", price=2925.40, open=2900.0, high=2940.0, low=2895.0, close=2918.0, volume=1250000, provider=PROVIDER, as_of=now, mock=True),
        Quote(symbol="TCS", price=3842.10, open=3820.0, high=3860.0, low=3810.0, close=3830.0, volume=420000, provider=PROVIDER, as_of=now, mock=True),
        Quote(symbol="INFY", price=1580.75, open=1570.0, high=1595.0, low=1565.0, close=1575.0, volume=980000, provider=PROVIDER, as_of=now, mock=True),
        Quote(symbol="NIFTY", price=24560.25, open=24480.0, high=24620.0, low=24450.0, close=24500.0, volume=0, provider=PROVIDER, as_of=now, mock=True),
        Quote(symbol="BANKNIFTY", price=52140.50, open=51900.0, high=52300.0, low=51850.0, close=52000.0, volume=0, provider=PROVIDER, as_of=now, mock=True),
        Quote(symbol="TATAMOTORS", price=985.20, open=975.0, high=995.0, low=970.0, close=980.0, volume=320000, provider=PROVIDER, as_of=now, mock=True),
        Quote(symbol="HDFCBANK", price=1620.30, open=1610.0, high=1635.0, low=1605.0, close=1615.0, volume=540000, provider=PROVIDER, as_of=now, mock=True),
        Quote(symbol="NIFTY 50", price=24560.25, open=24480.0, high=24620.0, low=24450.0, close=24500.0, volume=0, provider=PROVIDER, as_of=now, mock=True),
    ]


def mock_options(symbol: str = "NIFTY") -> list[OptionContract]:
    now = _now()
    expiry = "2026-11-26"
    strikes = [24400, 24500, 24600]
    out: list[OptionContract] = []
    for s in strikes:
        out.append(OptionContract(symbol=symbol, expiry=expiry, strike=s, option_type="CE", bid=s and None, ask=None, last=120.0 + (s-24400)/100*10, iv=15.2, delta=0.5, gamma=0.001, theta=-2.5, vega=8.0, oi=100000, volume=5000, provider=PROVIDER, as_of=now, mock=True))
        out.append(OptionContract(symbol=symbol, expiry=expiry, strike=s, option_type="PE", bid=None, ask=None, last=110.0, iv=15.5, delta=-0.45, gamma=0.001, theta=-2.3, vega=7.8, oi=90000, volume=4500, provider=PROVIDER, as_of=now, mock=True))
    return out


def mock_news() -> list[NewsItem]:
    now = _now()
    return [
        NewsItem(title="Mock: Market opens flat amid global cues", source="mock-feed", url=None, published_at=now, summary="Mock news item for development. Not real market news.", provider=PROVIDER, mock=True),
        NewsItem(title="Mock: RBI policy update expected", source="mock-feed", url=None, published_at=now, summary="Mock item. No real event implied.", provider=PROVIDER, mock=True),
    ]
