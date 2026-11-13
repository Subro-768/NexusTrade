"""Synchronization with duplicate-event protection."""
from __future__ import annotations

import json
from datetime import datetime, timezone
from typing import Any, Dict

from ..db.database import database, get_connection


def _iso(dt: datetime) -> str:
    return dt.astimezone(timezone.utc).isoformat() if dt.tzinfo else dt.replace(tzinfo=timezone.utc).isoformat()


def ingest_event(event_id: str, device: str, payload: Dict[str, Any]) -> dict:
    with database() as conn:
        now = datetime.now(timezone.utc)
        cur = conn.execute(
            "INSERT OR IGNORE INTO sync_events(event_id, device, payload, created_at) VALUES (?,?,?,?)",
            (event_id, device, json.dumps(payload), _iso(now)),
        )
        if cur.rowcount == 0:
            return {"event_id": event_id, "status": "duplicate", "processed": False}
        sid = cur.lastrowid
        conn.execute("UPDATE sync_events SET processed_at=? WHERE id=?", (_iso(now), sid))
        return {"event_id": event_id, "status": "accepted", "processed": True}


def list_events(limit: int = 50) -> list[dict]:
    conn = get_connection()
    try:
        rows = conn.execute("SELECT * FROM sync_events ORDER BY id DESC LIMIT ?", (limit,)).fetchall()
        out = []
        for r in rows:
            d = dict(r)
            try:
                d["payload"] = json.loads(d["payload"])
            except Exception:
                pass
            out.append(d)
        return out
    finally:
        conn.close()
