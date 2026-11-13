"""Typed schema for Day Trader Skill structured output."""
from __future__ import annotations

from datetime import datetime
from typing import Literal, Optional

from pydantic import BaseModel, ConfigDict, Field, model_validator


class SkillMarketContext(BaseModel):
    model_config = ConfigDict(extra="forbid")
    trend: str
    volatility: str
    market_status: str
    notes: list[str] = Field(default_factory=list)


class SkillSetup(BaseModel):
    model_config = ConfigDict(extra="forbid")
    description: str
    entry_condition: str
    invalidation_condition: str
    stop_loss_rationale: str
    target_rationale: str


class DayTraderSkillOutput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    status: Literal["research_candidate", "no_setup", "insufficient_data", "invalid_data"]
    instrument: Optional[str] = None
    market: Optional[str] = None
    direction: Optional[Literal["long", "short", "neutral"]] = None
    setup: Optional[SkillSetup] = None
    supporting_evidence: list[str] = Field(default_factory=list)
    data_timestamp: Optional[datetime] = None
    data_freshness: Optional[str] = None
    confidence_explanation: Optional[str] = None
    risk_warnings: list[str] = Field(default_factory=list)
    # options (only when supplied)
    expiry: Optional[str] = None
    strike: Optional[float] = None
    option_type: Optional[str] = None
    premium: Optional[float] = None

    @model_validator(mode="after")
    def validate_candidate_completeness(self):
        if self.status == "research_candidate":
            required = {
                "instrument": self.instrument,
                "market": self.market,
                "direction": self.direction,
                "setup": self.setup,
                "data_timestamp": self.data_timestamp,
                "data_freshness": self.data_freshness,
                "confidence_explanation": self.confidence_explanation,
            }
            missing = [name for name, value in required.items() if value is None]
            if missing or not self.risk_warnings:
                raise ValueError("research_candidate is incomplete: " + ", ".join(missing or ["risk_warnings"]))
        if self.option_type is not None:
            if self.expiry is None or self.strike is None or self.premium is None:
                raise ValueError("option candidate requires verified expiry, strike, and premium fields")
        return self


class ResearchContext(BaseModel):
    model_config = ConfigDict(extra="forbid")
    symbol: str
    market: str = "NSE"
    quote_price: Optional[float] = None
    quote_provider: Optional[str] = None
    quote_timestamp: Optional[datetime] = None
    quote_is_mock: bool = False
    news: list[dict] = Field(default_factory=list)
    options: list[dict] = Field(default_factory=list)
    indicators: dict = Field(default_factory=dict)
    resource_mode: str = "off"
    ai_enabled: bool = False
