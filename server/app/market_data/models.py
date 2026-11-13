"""Market data models."""
from __future__ import annotations

from datetime import datetime
from typing import Literal, Optional

from pydantic import BaseModel, Field, model_validator


class Quote(BaseModel):
    symbol: str
    price: float
    open: Optional[float] = None
    high: Optional[float] = None
    low: Optional[float] = None
    close: Optional[float] = None
    volume: Optional[int] = None
    provider: str
    as_of: datetime
    mock: bool = False
    exchange: str = "NSE"
    name: Optional[str] = None
    instrument_type: str = "EQUITY"
    currency: str = "INR"
    previous_close: Optional[float] = None
    status: Literal["available", "stale", "unavailable"] = "available"
    classification: Literal["mock", "live", "delayed"] = "mock"
    staleness_seconds: Optional[int] = None
    error: Optional[str] = None


class Instrument(BaseModel):
    symbol: str = Field(min_length=1, max_length=32, pattern=r"^[A-Z0-9._ -]+$")
    name: str = Field(min_length=1, max_length=120)
    exchange: Literal["NSE", "BSE"]
    instrument_type: Literal["EQUITY", "INDEX"]
    currency: Literal["INR"] = "INR"
    provider_symbol: str = Field(min_length=1, max_length=64)


class Candle(BaseModel):
    symbol: str
    exchange: Literal["NSE", "BSE"]
    interval: Literal["1m", "5m", "15m", "1h", "1d", "1w"]
    timestamp: datetime
    open: float = Field(gt=0)
    high: float = Field(gt=0)
    low: float = Field(gt=0)
    close: float = Field(gt=0)
    volume: int = Field(ge=0)
    currency: Literal["INR"] = "INR"
    provider: str
    classification: Literal["mock", "live", "delayed"]
    is_stale: bool = False
    error: Optional[str] = None

    @model_validator(mode="after")
    def validate_ohlc(self):
        if self.high < max(self.open, self.close, self.low):
            raise ValueError("candle high must be >= open, close, and low")
        if self.low > min(self.open, self.close, self.high):
            raise ValueError("candle low must be <= open, close, and high")
        if self.timestamp.tzinfo is None:
            raise ValueError("candle timestamp must include a timezone")
        if self.timestamp > datetime.now(self.timestamp.tzinfo):
            raise ValueError("future candle timestamps are not allowed")
        return self


class MarketStatus(BaseModel):
    exchange: Literal["NSE", "BSE"]
    session: Literal["OPEN", "CLOSED", "PRE_MARKET", "POST_MARKET", "HOLIDAY"]
    timezone: Literal["Asia/Kolkata"] = "Asia/Kolkata"
    as_of: datetime
    provider: str
    classification: Literal["mock", "live", "delayed"]
    is_trading_day: bool
    market_open_time: str = "09:15"
    market_close_time: str = "15:30"


class OptionContract(BaseModel):
    symbol: str
    expiry: str
    strike: float
    option_type: str  # CE/PE
    bid: Optional[float] = None
    ask: Optional[float] = None
    last: Optional[float] = None
    iv: Optional[float] = None
    delta: Optional[float] = None
    gamma: Optional[float] = None
    theta: Optional[float] = None
    vega: Optional[float] = None
    oi: Optional[int] = None
    volume: Optional[int] = None
    provider: str
    as_of: datetime
    mock: bool = False


class NewsItem(BaseModel):
    title: str
    source: Optional[str] = None
    url: Optional[str] = None
    published_at: Optional[datetime] = None
    summary: Optional[str] = None
    provider: str
    mock: bool = False
