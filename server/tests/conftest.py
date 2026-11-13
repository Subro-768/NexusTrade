"""Isolated test database and in-process ASGI client.

The system Starlette TestClient currently blocks during lifespan startup in the
supported local environment. This small synchronous adapter uses httpx's ASGI
transport directly, so tests never open a listening socket or contact a server.
"""
from __future__ import annotations

import asyncio
import os
import tempfile
from pathlib import Path
from typing import Any

import httpx
import pytest


_TEST_ROOT = Path(tempfile.mkdtemp(prefix="nexustrade-tests-")).resolve()
_TEST_DB = _TEST_ROOT / "test.sqlite3"
os.environ["NEXUSTRADE_DB_PATH"] = str(_TEST_DB)
os.environ["NEXUSTRADE_DATA_DIR"] = str(_TEST_ROOT / "data")
os.environ["NEXUSTRADE_MODE"] = "off"
os.environ["NEXUSTRADE_AI_ENABLED"] = "false"
os.environ["NEXUSTRADE_SCHEDULER_ENABLED"] = "false"


class LocalASGIClient:
    """Synchronous test helper backed only by an in-process ASGI transport."""

    def __init__(self, app: Any):
        self.app = app

    def request(self, method: str, url: str, *, raise_app_exceptions: bool = True, **kwargs: Any) -> httpx.Response:
        async def send() -> httpx.Response:
            transport = httpx.ASGITransport(app=self.app, raise_app_exceptions=raise_app_exceptions)
            async with httpx.AsyncClient(transport=transport, base_url="http://testserver") as client:
                return await client.request(method, url, **kwargs)

        return asyncio.run(send())

    def get(self, url: str, **kwargs: Any) -> httpx.Response:
        return self.request("GET", url, **kwargs)

    def post(self, url: str, **kwargs: Any) -> httpx.Response:
        return self.request("POST", url, **kwargs)


@pytest.fixture(autouse=True)
def isolated_database():
    """Migrate and reset only the session's temporary database for each test."""
    from app.core.config import DB_PATH, INITIAL_VIRTUAL_CAPITAL_PAISE
    from app.db.database import get_connection, run_migrations
    from app.market_data.service import refresh_mock_data
    from app.market_data.service import market_data

    resolved_db = Path(DB_PATH).resolve()
    if not resolved_db.is_relative_to(_TEST_ROOT):
        raise RuntimeError(f"Refusing to run tests outside temporary DB: {resolved_db}")

    market_data.invalidate()

    run_migrations()
    conn = get_connection()
    try:
        conn.execute("PRAGMA foreign_keys=OFF")
        tables = [row[0] for row in conn.execute(
            "SELECT name FROM sqlite_master WHERE type='table' AND name != 'migrations'"
        )]
        for table in tables:
            # Table names are sourced from sqlite_master, never request data.
            conn.execute(f'DELETE FROM "{table}"')
        conn.execute(
            "INSERT INTO wallet(id, balance, currency, updated_at) VALUES (1, ?, 'INR', CURRENT_TIMESTAMP)",
            (INITIAL_VIRTUAL_CAPITAL_PAISE / 100.0,),
        )
        conn.execute(
            "INSERT INTO accounts(id, cash_paise, initial_capital_paise) VALUES (1, ?, ?)",
            (INITIAL_VIRTUAL_CAPITAL_PAISE, INITIAL_VIRTUAL_CAPITAL_PAISE),
        )
        conn.execute("PRAGMA foreign_keys=ON")
        conn.commit()
    finally:
        conn.close()

    refresh_mock_data()
    yield


@pytest.fixture
def client(monkeypatch: pytest.MonkeyPatch) -> LocalASGIClient:
    import fastapi.routing
    from app.main import app

    async def run_sync_handler_inline(func: Any, *args: Any, **kwargs: Any) -> Any:
        # This environment's AnyIO worker portal blocks under Python 3.14.
        # API tests are serial, so invoke sync handlers inline while preserving
        # the ASGI request/response path. This adapter does not test concurrency.
        return func(*args, **kwargs)

    monkeypatch.setattr(fastapi.routing, "run_in_threadpool", run_sync_handler_inline)
    return LocalASGIClient(app)
