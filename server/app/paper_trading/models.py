"""Typed contracts for the canonical, paper-only trading ledger."""
from __future__ import annotations

from datetime import datetime
import re
from typing import Literal, Optional

from pydantic import BaseModel, ConfigDict, Field, field_validator


def _validate_equity_symbol(value: str) -> str:
    symbol = value.strip().upper()
    if re.search(r"(?:\d(?:CE|PE)|\b(?:CE|PE)\b|OPTION|FUTURES?)$", symbol):
        raise ValueError("options and futures contracts are research-only")
    return symbol


class PaperOrderRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    client_order_id: str = Field(min_length=8, max_length=80, pattern=r"^[A-Za-z0-9._:-]+$")
    symbol: str = Field(min_length=1, max_length=32, pattern=r"^[A-Za-z0-9._ -]+$")
    side: Literal["BUY", "SELL"]
    quantity: int = Field(gt=0, le=1_000_000)
    order_type: Literal["MARKET"] = "MARKET"
    confirm: bool = False

    @field_validator("symbol")
    @classmethod
    def equity_symbol_only(cls, value: str) -> str:
        return _validate_equity_symbol(value)


class PaperOrderPreviewRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    symbol: str = Field(min_length=1, max_length=32, pattern=r"^[A-Za-z0-9._ -]+$")
    side: Literal["BUY", "SELL"]
    quantity: int = Field(gt=0, le=1_000_000)
    order_type: Literal["MARKET"] = "MARKET"

    @field_validator("symbol")
    @classmethod
    def equity_symbol_only(cls, value: str) -> str:
        return _validate_equity_symbol(value)


class RiskCheck(BaseModel):
    name: str
    passed: bool
    reason: str


class QuoteProvenance(BaseModel):
    provider: str
    is_mock: bool
    as_of: datetime
    is_stale: bool


class PaperOrderPreview(BaseModel):
    symbol: str
    side: Literal["BUY", "SELL"]
    quantity: int
    order_type: Literal["MARKET"]
    estimated_price_paise: int
    estimated_total_paise: int
    available_cash_paise: int
    available_position_quantity: int
    risk_checks: list[RiskCheck]
    quote: QuoteProvenance
    executable: bool


class ResetAccountRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    confirm: bool = False


class ResetAccountResponse(BaseModel):
    reset: bool
    cash_paise: int
    occurred_at: datetime
    history_preserved: bool


class TradeRecord(BaseModel):
    id: int
    order_id: int
    symbol: str
    side: Literal["BUY", "SELL"]
    quantity: int
    price_paise: int
    occurred_at: datetime
    data_source: str
    is_mock: bool
    realized_pnl_paise: int = 0
    status: Literal["FILLED"] = "FILLED"
    risk_decision: "RiskDecisionResponse"


class OpenPosition(BaseModel):
    symbol: str
    quantity: int
    average_price_paise: int
    cost_basis_paise: int
    current_price_paise: Optional[int] = None
    market_value_paise: Optional[int] = None
    unrealized_pnl_paise: Optional[int] = None
    data_source: Optional[str] = None
    as_of: Optional[datetime] = None
    is_mock: Optional[bool] = None
    is_stale: bool = True


class AccountSummary(BaseModel):
    initial_capital_paise: int
    cash_paise: int
    equity_paise: Optional[int]
    realized_pnl_paise: int
    unrealized_pnl_paise: Optional[int]
    positions: dict[str, int]
    open_positions: list[OpenPosition]
    valuation_complete: bool
    missing_quote_symbols: list[str] = Field(default_factory=list)


class ApiError(BaseModel):
    code: str
    message: str
    details: list[str] = Field(default_factory=list)
    order_status: Optional[Literal["REJECTED", "FAILED"]] = None


class QuoteResponse(BaseModel):
    symbol: str
    price_paise: int = Field(gt=0)
    provider: str = Field(min_length=1)
    is_mock: bool
    updated_at: datetime
    is_stale: bool
    exchange: str = "NSE"
    name: Optional[str] = None
    instrument_type: str = "EQUITY"
    currency: str = "INR"
    open: Optional[float] = None
    high: Optional[float] = None
    low: Optional[float] = None
    previous_close: Optional[float] = None
    volume: Optional[int] = None
    status: str = "available"
    classification: str = "mock"
    staleness_seconds: Optional[int] = None
    error: Optional[str] = None


class RiskDecisionResponse(BaseModel):
    accepted: bool
    policy_version: str
    reasons: list[str]


TradeRecord.model_rebuild()

