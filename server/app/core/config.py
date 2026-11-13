"""Application configuration.

Secrets come from environment variables or OS credential storage.
"""
from __future__ import annotations

import os
from functools import lru_cache
from pathlib import Path
from typing import Literal
from urllib.parse import urlsplit

from pydantic import Field, field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

ResourceMode = Literal["off", "hybrid", "dedicated"]
BASE_DIR = Path(__file__).resolve().parents[2]


class Settings(BaseSettings):
    app_name: str = "NexusTrade API"
    database_path: Path = Path.home() / ".local/share/nexustrade/nexustrade.sqlite3"
    api_host: str = "127.0.0.1"
    api_port: int = Field(default=8765, ge=1024, le=65535)
    request_timeout_seconds: float = Field(default=10.0, gt=0, le=120)
    initial_virtual_capital_paise: int = Field(default=100_000, ge=1_000, le=100_000_000_000)
    quote_stale_seconds: int = Field(default=300, ge=1, le=86_400)
    quote_cache_ttl_seconds: int = Field(default=5, ge=1, le=3600)
    candle_cache_ttl_seconds: int = Field(default=3600, ge=1, le=604_800)
    market_data_timeout_seconds: float = Field(default=5.0, gt=0, le=30)
    news_stale_seconds: int = Field(default=3600, ge=1, le=604_800)
    llama_cpp_url: str = ""
    ai_enabled: bool = False
    scheduler_enabled: bool = False
    sync_relay_url: str = ""
    log_level: str = "INFO"
    model_config = SettingsConfigDict(
        env_prefix="NEXUSTRADE_", env_file=str(BASE_DIR / ".env"),
        extra="ignore", hide_input_in_errors=True,
    )

    @field_validator("api_host")
    @classmethod
    def bind_loopback_only(cls, value: str) -> str:
        if value not in {"127.0.0.1", "localhost", "::1"}:
            raise ValueError("NEXUSTRADE_API_HOST must be a loopback address")
        return value

    @field_validator("llama_cpp_url")
    @classmethod
    def local_ai_endpoint_only(cls, value: str) -> str:
        if not value:
            return value
        parsed = urlsplit(value)
        if (parsed.scheme not in {"http", "https"} or parsed.hostname not in {"127.0.0.1", "localhost", "::1"}
                or parsed.username or parsed.password or parsed.query or parsed.fragment):
            raise ValueError("NEXUSTRADE_LLAMA_CPP_URL must be a loopback URL without embedded credentials")
        return value.rstrip("/")


@lru_cache
def get_settings() -> Settings:
    return Settings()


settings = get_settings()

# Back-compat module-level constants used across the codebase.
_configured_data = Path(os.getenv("NEXUSTRADE_DATA_DIR", str(BASE_DIR / "data"))).expanduser()
if not _configured_data.is_absolute():
    _configured_data = BASE_DIR / _configured_data
DATA_DIR = _configured_data.resolve()
DATA_DIR.mkdir(parents=True, exist_ok=True)

# Respect env override for DB path
_env_db = os.getenv("NEXUSTRADE_DB_PATH")
_configured_db = Path(_env_db or settings.database_path).expanduser()
if not _configured_db.is_absolute():
    _configured_db = BASE_DIR / _configured_db
DB_PATH = _configured_db.resolve()
# Ensure parent exists
DB_PATH.parent.mkdir(parents=True, exist_ok=True)

INITIAL_WALLET_BALANCE = settings.initial_virtual_capital_paise / 100.0  # INR
INITIAL_VIRTUAL_CAPITAL_PAISE = settings.initial_virtual_capital_paise

QUOTE_STALE_SECONDS = settings.quote_stale_seconds
NEWS_STALE_SECONDS = settings.news_stale_seconds

LLAMA_CPP_URL = settings.llama_cpp_url
AI_ENABLED = settings.ai_enabled

SCHEDULER_ENABLED = settings.scheduler_enabled
SYNC_RELAY_URL = settings.sync_relay_url

LOG_LEVEL = settings.log_level

DEFAULT_MODE: ResourceMode = os.getenv("NEXUSTRADE_MODE", "off")  # type: ignore[assignment]
DEFAULT_RESOURCE_MODE = DEFAULT_MODE
