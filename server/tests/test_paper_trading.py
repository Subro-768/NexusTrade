def test_health(client):
    response = client.get("/health")
    assert response.status_code == 200
    assert response.json()["status"] == "ok"


def test_mock_quote_is_explicitly_marked(client):
    quote = client.get("/api/v1/market/quote/RELIANCE").json()
    assert quote["is_mock"] is True
    assert quote["provider"] == "deterministic-mock"
    assert quote["price_paise"] > 0


def test_rejects_order_over_virtual_cash(client):
    rejected = client.post("/api/v1/paper/orders", json={
        "client_order_id": "test-overcash-0001", "symbol": "RELIANCE",
        "side": "BUY", "quantity": 1, "confirm": True,
    })
    assert rejected.status_code == 422
    assert "insufficient" in rejected.json()["message"].lower()


def test_order_input_validation(client):
    invalid = client.post("/api/v1/paper/orders", json={"symbol": "NIFTY", "side": "BUY", "quantity": 0})
    assert invalid.status_code == 422
