"""NSE exchange calendar (holidays + market hours).

Market hours: 09:15-15:30 IST, Mon-Fri, excluding holidays.
"""
from __future__ import annotations

from datetime import date, datetime, time, timedelta

from .timezone import IST, to_ist

MARKET_OPEN = time(9, 15)
MARKET_CLOSE = time(15, 30)

NSE_HOLIDAYS_2026 = {
    date(2026, 1, 26),
    date(2026, 3, 3),
    date(2026, 3, 26),
    date(2026, 3, 31),
    date(2026, 4, 3),
    date(2026, 4, 14),
    date(2026, 5, 1),
    date(2026, 5, 28),
    date(2026, 6, 26),
    date(2026, 8, 15),
    date(2026, 8, 27),
    date(2026, 9, 4),
    date(2026, 10, 2),
    date(2026, 10, 20),
    date(2026, 11, 9),
    date(2026, 11, 10),
    date(2026, 11, 24),
    date(2026, 12, 25),
}

HOLIDAYS = set(NSE_HOLIDAYS_2026)


def is_holiday(d: date) -> bool:
    return d in HOLIDAYS


def is_trading_day(dt: datetime) -> bool:
    ist = to_ist(dt)
    if ist.weekday() >= 5:
        return False
    if is_holiday(ist.date()):
        return False
    return True


def is_market_open(dt: datetime | None = None) -> bool:
    if dt is None:
        dt = datetime.now(IST)
    ist = to_ist(dt)
    if not is_trading_day(ist):
        return False
    t = ist.time()
    return MARKET_OPEN <= t <= MARKET_CLOSE


def next_market_open(dt: datetime | None = None) -> datetime:
    if dt is None:
        dt = datetime.now(IST)
    ist = to_ist(dt)
    day = ist.date()
    # start checking from today
    for i in range(0, 14):
        cand = day + timedelta(days=i)
        if cand.weekday() >= 5 or is_holiday(cand):
            continue
        open_dt = datetime.combine(cand, MARKET_OPEN, tzinfo=IST)
        if open_dt > ist:
            return open_dt
    # fallback
    return datetime.combine(day + timedelta(days=14), MARKET_OPEN, tzinfo=IST)
