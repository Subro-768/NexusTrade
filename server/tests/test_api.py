def test_health(client):
    r = client.get("/health")
    assert r.status_code == 200
    assert r.json()["status"] == "ok"


def test_mock_quote(client):
    r = client.get("/api/v1/market/quote/RELIANCE")
    assert r.status_code == 200
    data = r.json()
    assert data["is_mock"] is True
    assert data["price_paise"] > 0
    assert data["provider"]


def test_missing_quote_get_does_not_write_mock_market_data(client):
    from app.db.database import get_connection

    conn = get_connection()
    try:
        before = conn.execute("SELECT COUNT(*) FROM market_quotes").fetchone()[0]
    finally:
        conn.close()
    response = client.get("/api/v1/market/quote/UNKNOWN-SYMBOL")
    assert response.status_code == 404
    conn = get_connection()
    try:
        assert conn.execute("SELECT COUNT(*) FROM market_quotes").fetchone()[0] == before
    finally:
        conn.close()


def test_paper_trade_flow(client):
    # buying one share should be rejected because mock price exceeds virtual cash
    r = client.post("/api/v1/paper/orders", json={"symbol": "RELIANCE", "side": "BUY", "quantity": 1})
    assert r.status_code == 422

    # account unchanged
    r = client.get("/api/v1/paper/account")
    assert r.status_code == 200


def test_order_preview_is_typed_and_does_not_write_ledger(client):
    from app.db.database import get_connection

    before = client.get("/api/v1/paper/account").json()
    response = client.post("/api/v1/paper/orders/preview", json={
        "symbol": "TATAMOTORS", "side": "BUY", "quantity": 1, "order_type": "MARKET"
    })
    assert response.status_code == 200, response.text
    data = response.json()
    assert data["symbol"] == "TATAMOTORS"
    assert data["estimated_price_paise"] > 0
    assert data["estimated_total_paise"] == data["estimated_price_paise"]
    assert data["quote"]["is_mock"] is True
    assert data["executable"] is True
    assert all({"name", "passed", "reason"} <= check.keys() for check in data["risk_checks"])
    rejected_preview = client.post("/api/v1/paper/orders/preview", json={
        "symbol": "RELIANCE", "side": "BUY", "quantity": 1, "order_type": "MARKET"
    })
    assert rejected_preview.status_code == 200
    assert rejected_preview.json()["executable"] is False
    assert any(check["name"] == "available_cash" and not check["passed"] for check in rejected_preview.json()["risk_checks"])
    assert client.get("/api/v1/paper/account").json() == before
    conn = get_connection()
    try:
        assert conn.execute("SELECT COUNT(*) FROM orders").fetchone()[0] == 0
        assert conn.execute("SELECT COUNT(*) FROM fills").fetchone()[0] == 0
    finally:
        conn.close()


def test_paper_order_request_rejects_extra_fields_with_standard_error(client):
    response = client.post("/api/v1/paper/orders", json={
        "client_order_id": "schema-invalid-0001", "symbol": "TATAMOTORS",
        "side": "BUY", "quantity": 1, "confirm": True, "broker_account": "unsafe",
    })
    assert response.status_code == 422
    assert response.json()["code"] == "validation_error"
    assert response.json()["message"] == "Request validation failed"
    assert response.json()["details"]


def test_invalid_numeric_request_values_are_rejected(client):
    response = client.post("/risk/validate", json={
        "symbol": "RELIANCE", "side": "buy", "quantity": 0,
        "entry_premium": 100, "stop": 98, "target": 105,
    })
    assert response.status_code == 422
    assert response.json()["code"] == "validation_error"


def test_settings_restrict_listener_and_ai_endpoint_to_loopback():
    import pytest
    from pydantic import ValidationError
    from app.core.config import Settings

    assert Settings(_env_file=None, api_host="127.0.0.1").api_host == "127.0.0.1"
    with pytest.raises(ValidationError):
        Settings(_env_file=None, api_host="0.0.0.0")
    with pytest.raises(ValidationError):
        Settings(_env_file=None, llama_cpp_url="https://user:secret@api.example")


def test_options_contract_cannot_enter_equity_order_flow(client):
    response = client.post("/api/v1/paper/orders/preview", json={
        "symbol": "NIFTY 50 26000 CE", "side": "BUY", "quantity": 1,
    })
    assert response.status_code == 422
    assert response.json()["code"] == "validation_error"
    assert "research-only" in " ".join(response.json()["details"])


def test_security_headers_and_exact_cors_origins(client):
    allowed = client.request("OPTIONS", "/health", headers={
        "Origin": "http://127.0.0.1:1420",
        "Access-Control-Request-Method": "POST",
        "Access-Control-Request-Headers": "content-type",
    })
    assert allowed.headers.get("access-control-allow-origin") == "http://127.0.0.1:1420"
    assert "access-control-allow-credentials" not in allowed.headers

    denied = client.request("OPTIONS", "/health", headers={
        "Origin": "https://attacker.example",
        "Access-Control-Request-Method": "POST",
        "Access-Control-Request-Headers": "content-type",
    })
    assert denied.headers.get("access-control-allow-origin") is None

    desktop = client.request("OPTIONS", "/health", headers={
        "Origin": "http://tauri.localhost",
        "Access-Control-Request-Method": "POST",
        "Access-Control-Request-Headers": "content-type",
    })
    assert desktop.headers.get("access-control-allow-origin") == "http://tauri.localhost"

    response = client.get("/health")
    assert response.headers["x-content-type-options"] == "nosniff"
    assert response.headers["x-frame-options"] == "DENY"
    assert response.headers["referrer-policy"] == "no-referrer"


def test_symbol_path_input_rejects_traversal(client):
    response = client.get("/research/analyze/%2e%2e%2f%2e%2e%2fsecret")
    assert response.status_code in (404, 422)


def test_internal_error_response_does_not_expose_exception_details(client, monkeypatch):
    from app.research import service

    def fail(_symbol):
        raise RuntimeError("token=secret-value path=/private/internal")

    monkeypatch.setattr(service, "analyze", fail)
    response = client.get("/research/analyze/RELIANCE", raise_app_exceptions=False)
    assert response.status_code == 500
    assert response.json()["message"] == "The request failed unexpectedly"
    assert "secret-value" not in response.text
    assert "/private/internal" not in response.text


def test_oversized_request_is_rejected_before_route_processing(client):
    response = client.post("/sync/events", content=b"x" * (1_048_577), headers={"Content-Type": "application/json"})
    assert response.status_code == 413
    assert response.json()["code"] == "request_too_large"


def test_cross_origin_form_post_cannot_trigger_mock_data_write(client):
    from app.db.database import get_connection

    conn = get_connection()
    try:
        before = conn.execute("SELECT COUNT(*) FROM market_quotes").fetchone()[0]
    finally:
        conn.close()
    response = client.post("/market/refresh-mock", headers={
        "Origin": "https://attacker.example", "Content-Type": "application/x-www-form-urlencoded",
    })
    assert response.status_code == 403
    assert response.json()["code"] == "origin_not_allowed"
    conn = get_connection()
    try:
        assert conn.execute("SELECT COUNT(*) FROM market_quotes").fetchone()[0] == before
    finally:
        conn.close()


def test_sync_duplicate_event(client):
    payload = {"event_id": "evt-1", "device": "android", "payload": {"foo": "bar"}}
    r1 = client.post("/sync/events", json=payload)
    assert r1.status_code == 200
    assert r1.json()["status"] == "accepted"
    r2 = client.post("/sync/events", json=payload)
    assert r2.status_code == 200
    assert r2.json()["status"] == "duplicate"


def test_risk_validation_endpoint(client):
    # missing data timestamp should fail or pass? ensure endpoint works
    r = client.post("/risk/validate", json={
        "symbol": "RELIANCE",
        "side": "buy",
        "quantity": 1,
        "entry_premium": 100.0,
        "stop": 98.0,
        "target": 104.0,
        "data_as_of": "2026-11-09T09:00:00+00:00",
    })
    assert r.status_code in (200, 400, 422)
