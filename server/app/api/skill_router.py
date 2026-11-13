"""Day Trader Skill API."""
from __future__ import annotations

from fastapi import APIRouter, HTTPException, Path, Query

from ..research.ollama_provider import get_provider
from ..research.day_trader_skill import build_context, run_skill

skill_router = APIRouter(prefix="/ai", tags=["ai"])


@skill_router.get("/status")
def ai_status():
    p = get_provider()
    st = p.status()
    return {
        "ai_enabled": __import__("os").getenv("NEXUSTRADE_AI_ENABLED", "false"),
        "ollama_installed": p.is_installed(),
        "ollama_running": st.get("running", False),
        "models": st.get("models", []),
        "error": st.get("error"),
    }


@skill_router.get("/models")
def ai_models():
    p = get_provider()
    return {"models": p.list_models()}


@skill_router.get("/skill/context/{symbol}")
def skill_context(symbol: str = Path(min_length=1, max_length=32, pattern=r"^[A-Za-z0-9._ -]+$")):
    return build_context(symbol).model_dump(mode="json")


@skill_router.post("/skill/run/{symbol}")
def skill_run(symbol: str = Path(min_length=1, max_length=32, pattern=r"^[A-Za-z0-9._ -]+$"),
              model: str | None = Query(default=None, min_length=1, max_length=128, pattern=r"^[A-Za-z0-9_.:/-]+$")):
    if model is not None and model not in get_provider().list_models():
        raise HTTPException(status_code=422, detail="requested local model is unavailable")
    return run_skill(symbol, model=model)
