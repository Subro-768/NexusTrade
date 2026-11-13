"""Scheduler for research runs (Mon-Fri 09:00-15:00 IST, trading days only)."""
from __future__ import annotations

from datetime import datetime, time, timedelta
from typing import Optional

from ..core.timezone import IST, now_ist
from ..core.exchange_calendar import is_trading_day, is_market_open, next_market_open
from ..core.resource_manager import resource_manager
from ..core.logging import log


RESEARCH_START = time(9, 0)
RESEARCH_END = time(15, 0)


def should_run_research(now: Optional[datetime] = None) -> bool:
    if now is None:
        now = now_ist()
    ist = now.astimezone(IST) if now.tzinfo else now.replace(tzinfo=IST)
    if not is_trading_day(ist):
        return False
    if not (RESEARCH_START <= ist.time() <= RESEARCH_END):
        return False
    if not resource_manager.can_run_analysis():
        return False
    return True


def next_research_window(now: Optional[datetime] = None) -> datetime:
    if now is None:
        now = now_ist()
    ist = now.astimezone(IST) if now.tzinfo else now.replace(tzinfo=IST)
    # find next trading day 09:00
    day = ist.date()
    for i in range(0, 14):
        cand = day + timedelta(days=i)
        dt = datetime.combine(cand, RESEARCH_START, tzinfo=IST)
        if cand.weekday() >= 5:
            continue
        # holiday check via exchange calendar
        from ..core.exchange_calendar import is_holiday
        if is_holiday(cand):
            continue
        if dt > ist:
            return dt
    return datetime.combine(day + timedelta(days=14), RESEARCH_START, tzinfo=IST)


def scheduler_status() -> dict:
    now = now_ist()
    return {
        "now_ist": now.isoformat(),
        "trading_day": is_trading_day(now),
        "market_open": is_market_open(now),
        "should_run_research": should_run_research(now),
        "next_market_open": next_market_open(now).isoformat(),
        "next_research_window": next_research_window(now).isoformat(),
        "mode": resource_manager.mode,
        "ai_loaded": resource_manager.ai_loaded(),
    }
