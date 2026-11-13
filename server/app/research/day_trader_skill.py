"""Provider-independent Day Trader Skill.

Builds a structured prompt and validates/parses LLM output.
Works when AI is disabled (returns insufficient/None).
"""
from __future__ import annotations

import json
from datetime import datetime, timezone
from typing import Any, Dict, Optional

from .skill_schema import DayTraderSkillOutput, ResearchContext
from .ollama_provider import get_provider
from ..core.config import AI_ENABLED
from ..core.resource_manager import resource_manager
from ..core.logging import log
from ..market_data.service import latest_quote, is_stale, recent_news, options_chain


SKILL_INSTRUCTIONS = """You are a day-trading research assistant. You do not place trades.
Use only the supplied market data. Do not invent prices, premiums, expiries, strikes, Greeks, or news.
Return strict JSON matching the schema. If data is missing or stale, return status "invalid_data" or "insufficient_data".
Evaluate market context, trend, volatility, setup, entry, invalidation, stop rationale, target rationale.
Every candidate must include data timestamp, freshness, confidence explanation, risk warnings.
"""


def build_context(symbol: str) -> ResearchContext:
    q = latest_quote(symbol)
    news = recent_news(5)
    opts = options_chain(symbol)
    now = datetime.now(timezone.utc)
    rc = ResearchContext(
        symbol=symbol,
        quote_price=q.price if q else None,
        quote_provider=q.provider if q else None,
        quote_timestamp=q.as_of if q else None,
        quote_is_mock=getattr(q, "mock", q.provider == "mock") if q else False,
        news=[{"title": n.title, "provider": n.provider} for n in news],
        options=[{"expiry": o.expiry, "strike": o.strike, "type": o.option_type, "last": o.last, "provider": o.provider} for o in opts],
        resource_mode=resource_manager.mode,
        ai_enabled=AI_ENABLED,
    )
    return rc


def _staleness_status(q) -> str:
    if q is None:
        return "insufficient_data"
    if is_stale(q):
        return "invalid_data"
    return "ok"


def run_skill(symbol: str, model: Optional[str] = None) -> Dict[str, Any]:
    q = latest_quote(symbol)
    status = _staleness_status(q)
    if status != "ok":
        return DayTraderSkillOutput(
            status="insufficient_data" if status == "insufficient_data" else "invalid_data",
            instrument=symbol,
            market="NSE",
            data_timestamp=q.as_of if q else None,
            data_freshness="stale" if status == "invalid_data" else "missing",
            risk_warnings=["Market data missing or stale."],
        ).model_dump(mode="json")

    if not AI_ENABLED or not resource_manager.can_run_analysis():
        # Disabled inference cannot claim a setup or a risk decision.
        out = DayTraderSkillOutput(
            status="no_setup",
            instrument=symbol,
            market="NSE",
            direction="neutral",
            supporting_evidence=[f"Quote {q.price} from {q.provider}"],
            data_timestamp=q.as_of,
            data_freshness="fresh",
            confidence_explanation="AI disabled; no research setup was generated.",
            risk_warnings=["AI disabled. No candidate or order validation is available."],
        )
        return out.model_dump(mode="json")

    provider = get_provider()
    st = provider.status()
    if not st.get("running"):
        return DayTraderSkillOutput(
            status="insufficient_data",
            instrument=symbol,
            market="NSE",
            data_timestamp=q.as_of,
            data_freshness="fresh",
            risk_warnings=["Local AI unavailable; no research setup was generated."],
        ).model_dump(mode="json")

    if not model:
        models = st.get("models", [])
        model = models[0] if models else None
    if not model:
        return DayTraderSkillOutput(
            status="insufficient_data",
            instrument=symbol,
            market="NSE",
            data_timestamp=q.as_of,
            data_freshness="fresh",
            risk_warnings=["No local model available."],
        ).model_dump(mode="json")

    ctx = build_context(symbol)
    prompt = SKILL_INSTRUCTIONS + "\n\nResearch context JSON:\n" + ctx.model_dump_json() + "\n\nReturn JSON only."

    try:
        raw = provider.generate(model, prompt, timeout=60.0)
    except Exception:
        log.warning("skill generation request failed")
        return DayTraderSkillOutput(
            status="insufficient_data",
            instrument=symbol,
            market="NSE",
            data_timestamp=q.as_of,
            data_freshness="fresh",
            risk_warnings=["AI generation failed; no research setup was generated."],
        ).model_dump(mode="json")

    # parse JSON
    try:
        parsed = json.loads(raw)
    except json.JSONDecodeError:
        # try extract
        try:
            start = raw.find("{")
            end = raw.rfind("}")
            parsed = json.loads(raw[start:end+1])
        except Exception:
            parsed = {}
    try:
        out = DayTraderSkillOutput(**parsed)
    except Exception:
        log.warning("skill output schema validation failed")
        out = DayTraderSkillOutput(
            status="invalid_data",
            instrument=symbol,
            market="NSE",
            data_timestamp=q.as_of,
            data_freshness="fresh",
            risk_warnings=["AI response did not match the required research schema."],
        )
    # enforce data timestamp/freshness from actual data
    out.data_timestamp = q.as_of
    out.data_freshness = "fresh"
    return out.model_dump(mode="json")
