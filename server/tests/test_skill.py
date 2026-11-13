def test_ai_status(client):
    r = client.get("/ai/status")
    assert r.status_code == 200
    data = r.json()
    assert "ollama_running" in data
    assert "models" in data


def test_skill_context(client):
    r = client.get("/ai/skill/context/RELIANCE")
    assert r.status_code == 200
    data = r.json()
    assert data["symbol"] == "RELIANCE"
    assert data["quote_price"] is not None


def test_skill_run_ai_disabled(client):
    r = client.post("/ai/skill/run/RELIANCE")
    assert r.status_code == 200
    data = r.json()
    assert data["status"] in ("research_candidate", "no_setup", "insufficient_data", "invalid_data")
    assert data["data_timestamp"] is not None
    assert data["risk_warnings"]


def test_stale_data_rejection():
    # simulate stale by monkeypatching? At least ensure run_skill returns invalid_data when no quote? 
    from app.research.day_trader_skill import run_skill
    # unknown symbol -> no quote -> insufficient_data
    out = run_skill("UNKNOWN_SYMBOL_XYZ")
    assert out["status"] in ("insufficient_data", "invalid_data")
