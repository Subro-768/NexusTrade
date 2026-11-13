"""Deterministic risk validation engine.

Validates trade ideas using code, not AI.
"""
from __future__ import annotations

from dataclasses import dataclass, asdict
from datetime import datetime, timezone
from typing import Optional

from ..core.config import QUOTE_STALE_SECONDS
from ..market_data.service import latest_quote, is_stale


class RiskError(ValueError):
    """Raised when an order fails deterministic risk validation."""


@dataclass
class TradeIdea:
    symbol: str
    side: str  # buy/sell
    quantity: int
    entry_premium: float
    stop: float
    target: float
    instrument: str = "equity"
    expiry: Optional[str] = None
    strike: Optional[float] = None
    option_type: Optional[str] = None


@dataclass
class ValidationResult:
    ok: bool
    reasons: list[str]
    max_loss: float
    risk_reward: Optional[float]

    def to_dict(self) -> dict:
        return asdict(self)


def validate_trade_idea(idea: TradeIdea, wallet_balance: float, data_as_of: Optional[datetime] = None) -> ValidationResult:
    reasons: list[str] = []
    side = idea.side.lower()
    if side not in ("buy", "sell"):
        reasons.append("side must be buy or sell")
    if idea.quantity <= 0:
        reasons.append("quantity must be positive")
    if idea.entry_premium <= 0:
        reasons.append("entry premium must be positive")
    if idea.stop <= 0:
        reasons.append("stop must be positive")
    if idea.target <= 0:
        reasons.append("target must be positive")

    # directional consistency
    if side == "buy":
        if not (idea.stop < idea.entry_premium < idea.target):
            reasons.append("for buy: stop < entry < target")
    else:
        if not (idea.target < idea.entry_premium < idea.stop):
            reasons.append("for sell: target < entry < stop")

    # max loss
    if side == "buy":
        max_loss = (idea.entry_premium - idea.stop) * idea.quantity
    else:
        max_loss = (idea.stop - idea.entry_premium) * idea.quantity
    if max_loss < 0:
        max_loss = 0.0
        reasons.append("invalid stop placement")

    if max_loss > wallet_balance:
        reasons.append("max loss exceeds wallet balance")

    # risk/reward
    reward = abs(idea.target - idea.entry_premium) * idea.quantity
    rr = (reward / max_loss) if max_loss > 0 else None
    if rr is not None and rr < 0.5:
        reasons.append("risk/reward below 0.5")

    # position size cap: max 50% of wallet
    notional = idea.entry_premium * idea.quantity
    if notional > wallet_balance * 0.5 and wallet_balance > 0:
        reasons.append("position size exceeds 50% of wallet")

    # data freshness check
    if data_as_of is not None:
        now = datetime.now(timezone.utc)
        as_of = data_as_of if data_as_of.tzinfo else data_as_of.replace(tzinfo=timezone.utc)
        age = (now - as_of).total_seconds()
        if age < 0 or age > QUOTE_STALE_SECONDS:
            reasons.append("market data stale")
    else:
        reasons.append("missing market data timestamp")

    # quote availability check
    q = latest_quote(idea.symbol)
    if q is None:
        reasons.append("no market quote available")
    else:
        if is_stale(q):
            reasons.append("latest quote stale")

    ok = len(reasons) == 0
    return ValidationResult(ok=ok, reasons=reasons, max_loss=round(max_loss, 2), risk_reward=(round(rr, 2) if rr is not None else None))


def validate_order(*, side: str, quantity: int, price_paise: int, cash_paise: int, position: int = 0) -> None:
    """Deterministic order validation for paper trading (prices in paise)."""
    side = side.upper()
    if side not in ("BUY", "SELL"):
        raise RiskError("side must be BUY or SELL")
    if quantity <= 0 or quantity > 1_000_000:
        raise RiskError("quantity must be between 1 and 1,000,000")
    if price_paise <= 0:
        raise RiskError("price must be positive")
    if side == "BUY":
        cost = quantity * price_paise
        if cost > cash_paise:
            raise RiskError("insufficient cash for order")
    else:
        if position < quantity:
            raise RiskError("insufficient position to sell")
    # basic sanity: no negative cash result
    if cash_paise < 0:
        raise RiskError("invalid cash")
