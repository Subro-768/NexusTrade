"""Timezone helpers. All market logic uses IST (Asia/Kolkata)."""
from __future__ import annotations

from datetime import datetime, time, timedelta
from zoneinfo import ZoneInfo

IST = ZoneInfo("Asia/Kolkata")
UTC = ZoneInfo("UTC")


def now_ist() -> datetime:
    return datetime.now(IST)


def to_ist(dt: datetime) -> datetime:
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=UTC)
    return dt.astimezone(IST)


def is_weekend(dt: datetime) -> bool:
    d = to_ist(dt) if dt.tzinfo else dt.replace(tzinfo=IST)
    return d.weekday() >= 5  # Sat=5, Sun=6
