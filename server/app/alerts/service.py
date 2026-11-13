"""Alerts management."""
from __future__ import annotations

from datetime import datetime, timezone
from typing import List, Optional

from ..db.database import get_connection


def _iso(dt: datetime) -> str:
    return dt.astimezone(timezone.utc).isoformat() if dt.tzinfo else dt.replace(tzinfo=timezone.utc).isoformat()


def create_alert(alert_type: str, title: str, body: str = "", instrument: Optional[str] = None,
                 event_timestamp: Optional[datetime] = None, data_freshness: Optional[str] = None,
                 risk_info: Optional[str] = None, status: str = "new") -> dict:
    if event_timestamp is None:
        event_timestamp = datetime.now(timezone.utc)
    conn = get_connection()
    try:
        cur = conn.execute(
            """INSERT INTO alerts(alert_type, title, body, instrument, event_timestamp, data_freshness, risk_info, status, created_at)
               VALUES (?,?,?,?,?,?,?,?,?)""",
            (alert_type, title, body, instrument, _iso(event_timestamp), data_freshness, risk_info, status, _iso(datetime.now(timezone.utc))),
        )
        conn.commit()
        aid = cur.lastrowid
    finally:
        conn.close()
    return {"id": aid, "alert_type": alert_type, "title": title, "status": status}


def list_alerts(status: Optional[str] = None, limit: int = 50) -> List[dict]:
    conn = get_connection()
    try:
        if status:
            rows = conn.execute("SELECT * FROM alerts WHERE status=? ORDER BY id DESC LIMIT ?", (status, limit)).fetchall()
        else:
            rows = conn.execute("SELECT * FROM alerts ORDER BY id DESC LIMIT ?", (limit,)).fetchall()
        return [dict(r) for r in rows]
    finally:
        conn.close()


def update_alert_status(alert_id: int, status: str) -> bool:
    conn = get_connection()
    try:
        cur = conn.execute("UPDATE alerts SET status=? WHERE id=?", (status, alert_id))
        conn.commit()
        return cur.rowcount > 0
    finally:
        conn.close()
