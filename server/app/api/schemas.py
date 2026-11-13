"""Pydantic request/response schemas."""
from __future__ import annotations

from typing import Any, Literal, Optional
from pydantic import BaseModel, ConfigDict, Field, field_validator


class ModeRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    mode: Literal["off", "hybrid", "dedicated", "OFF", "HYBRID", "DEDICATED"]

    @field_validator("mode", mode="before")
    @classmethod
    def normalize_mode(cls, value: object) -> object:
        return value.lower() if isinstance(value, str) else value


class OpenTradeRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    symbol: str = Field(min_length=1, max_length=32, pattern=r"^[A-Za-z0-9._ -]+$")
    side: Literal["buy", "sell"] = "buy"
    quantity: int = Field(gt=0, le=1_000_000)
    entry_price: float = Field(gt=0, le=1_000_000_000)
    stop: Optional[float] = Field(default=None, gt=0, le=1_000_000_000)
    target: Optional[float] = Field(default=None, gt=0, le=1_000_000_000)
    max_loss: Optional[float] = Field(default=None, ge=0, le=1_000_000_000_000)
    data_as_of: Optional[str] = Field(default=None, max_length=40)
    provider: Optional[str] = Field(default=None, max_length=64)
    confirm: bool = False


class CloseTradeRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    exit_price: float = Field(gt=0, le=1_000_000_000)


class ValidateIdeaRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    symbol: str = Field(min_length=1, max_length=32, pattern=r"^[A-Za-z0-9._ -]+$")
    side: Literal["buy", "sell"] = "buy"
    quantity: int = Field(gt=0, le=1_000_000)
    entry_premium: float = Field(gt=0, le=1_000_000_000)
    stop: float = Field(gt=0, le=1_000_000_000)
    target: float = Field(gt=0, le=1_000_000_000)
    instrument: Literal["equity", "option"] = "equity"
    expiry: Optional[str] = Field(default=None, max_length=16)
    strike: Optional[float] = Field(default=None, gt=0, le=1_000_000_000)
    option_type: Optional[Literal["CE", "PE"]] = None
    data_as_of: Optional[str] = Field(default=None, max_length=40)


class SyncEventRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    event_id: str = Field(min_length=1, max_length=128, pattern=r"^[A-Za-z0-9._:-]+$")
    device: str = Field(default="android", min_length=1, max_length=32, pattern=r"^[A-Za-z0-9._ -]+$")
    payload: dict[str, Any]


class AlertCreateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    alert_type: str = Field(min_length=1, max_length=32, pattern=r"^[A-Za-z0-9_-]+$")
    title: str = Field(min_length=1, max_length=200)
    body: str = Field(default="", max_length=4_000)
    instrument: Optional[str] = Field(default=None, max_length=32, pattern=r"^[A-Za-z0-9._ -]+$")
    data_freshness: Optional[str] = Field(default=None, max_length=64)
    risk_info: Optional[str] = Field(default=None, max_length=1_000)
