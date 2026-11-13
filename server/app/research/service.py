"""AI research service.

Analyzes actual retrieved data. Returns 'Insufficient data' when data missing/stale.
LLM (llama.cpp) is optional and lazy-loaded; never at startup.
"""
from __future__ import annotations

from datetime import datetime, timezone
from typing import Optional, Dict, Any

from ..core.config import AI_ENABLED, LLAMA_CPP_URL
from ..core.resource_manager import resource_manager
from ..core.logging import log
from ..market_data.service import latest_quote, is_stale, recent_news, options_chain
from ..risk.engine import validate_trade_idea, TradeIdea


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def analyze(symbol: str) -> Dict[str, Any]:
    quote = latest_quote(symbol)
    if quote is None:
        return {"symbol": symbol, "status": "Insufficient data", "reason": "no quote", "data_as_of": None}
    if is_stale(quote):
        return {"symbol": symbol, "status": "Insufficient data", "reason": "stale quote", "data_as_of": quote.as_of.isoformat()}

    news = recent_news(5)
    opts = options_chain(symbol)

    idea = TradeIdea(
        symbol=symbol,
        side="buy",
        quantity=1,
        entry_premium=quote.price,
        stop=round(quote.price * 0.98, 2),
        target=round(quote.price * 1.04, 2),
        instrument="equity",
    )
    from ..paper_trading.engine import get_account_cash_paise
    vr = validate_trade_idea(idea, get_account_cash_paise() / 100.0, data_as_of=quote.as_of)

    summary = (
        f"Symbol {symbol} last {quote.price} ({quote.provider}, as of {quote.as_of.isoformat()}). "
        f"News items: {len(news)}. Options contracts: {len(opts)}. "
        f"Research candidate: buy 1 @ {idea.entry_premium}, stop {idea.stop}, target {idea.target}. "
        f"Risk validation: {'passed' if vr.ok else 'failed'} ({'; '.join(vr.reasons) if vr.reasons else 'ok'}). "
        "Research candidate only, not a guaranteed signal. Simulated P&L only."
    )

    llm_used = False
    if AI_ENABLED and resource_manager.ai_loaded() and LLAMA_CPP_URL:
        try:
            import httpx
            r = httpx.post(LLAMA_CPP_URL + "/completion", json={"prompt": summary, "n_predict": 128}, timeout=10)
            if r.status_code == 200:
                llm_used = True
                extra = r.json().get("content", "")
                summary = summary + " AI note: " + str(extra)[:200]
        except Exception:
            log.warning("local llama.cpp research request failed")

    report = {
        "symbol": symbol,
        "status": "ok",
        "summary": summary,
        "data_as_of": quote.as_of.isoformat(),
        "provider": quote.provider,
        "mock": getattr(quote, "mock", quote.provider == "mock"),
        "risk_validated": vr.ok,
        "risk": vr.to_dict(),
        "llm_used": llm_used,
        "news_count": len(news),
        "options_count": len(opts),
    }

    from ..db.database import get_connection
    conn = get_connection()
    try:
        conn.execute(
            "INSERT INTO research_reports(symbol, summary, data_as_of, provider, risk_validated, created_at) VALUES (?,?,?,?,?,?)",
            (symbol, summary, quote.as_of.isoformat(), quote.provider, 1 if vr.ok else 0, _now_iso()),
        )
        conn.commit()
    finally:
        conn.close()

    return report


def validate_candidate(*args, **kwargs):
    from ..risk.engine import TradeIdea, validate_trade_idea
    from ..paper_trading.engine import get_account_cash_paise

    idea = None
    data_as_of = None
    if args:
        if isinstance(args[0], TradeIdea):
            idea = args[0]
        elif isinstance(args[0], dict):
            d = args[0]
            idea = TradeIdea(
                symbol=d.get("symbol", ""),
                side=d.get("side", "buy"),
                quantity=d.get("quantity", 1),
                entry_premium=d.get("entry_premium", d.get("entry_price", 0)),
                stop=d.get("stop", 0),
                target=d.get("target", 0),
                instrument=d.get("instrument", "equity"),
                expiry=d.get("expiry"),
                strike=d.get("strike"),
                option_type=d.get("option_type"),
            )
            data_as_of = d.get("data_as_of")
    if idea is None and kwargs:
        idea = TradeIdea(
            symbol=kwargs.get("symbol", ""),
            side=kwargs.get("side", "buy"),
            quantity=kwargs.get("quantity", 1),
            entry_premium=kwargs.get("entry_premium", kwargs.get("entry_price", 0)),
            stop=kwargs.get("stop", 0),
            target=kwargs.get("target", 0),
            instrument=kwargs.get("instrument", "equity"),
            expiry=kwargs.get("expiry"),
            strike=kwargs.get("strike"),
            option_type=kwargs.get("option_type"),
        )
        data_as_of = kwargs.get("data_as_of")
    if idea is None:
        return {"ok": False, "reasons": ["invalid candidate"]}
    if isinstance(data_as_of, str):
        try:
            data_as_of = datetime.fromisoformat(data_as_of)
        except ValueError:
            data_as_of = None
    return validate_trade_idea(idea, get_account_cash_paise() / 100.0, data_as_of=data_as_of)
