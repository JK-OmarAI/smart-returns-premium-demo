from datetime import datetime, timedelta, timezone

import pytest
from fastapi.testclient import TestClient

from app import server, store

AUTH = ("demo", "z" * 43)
WRITE = {"X-Demo-Write": "1"}


@pytest.fixture
def hosted(monkeypatch, tmp_path):
    monkeypatch.setattr(store, "DB_PATH", tmp_path / "demo.sqlite3")
    monkeypatch.setenv("SMART_RETURNS_HOSTED", "1")
    monkeypatch.setenv("DEMO_ACCESS_ENABLED", "true")
    monkeypatch.setenv("DEMO_ACCESS_PASSWORD", AUTH[1])
    monkeypatch.setenv("DEMO_ACCESS_START_UTC", datetime.now(timezone.utc).isoformat())
    with TestClient(server.app, base_url="https://demo.example") as client:
        yield client


def test_hosted_authentication_and_surface(hosted):
    routes = [
        ("GET", "/"), ("GET", "/health"), ("GET", "/static/app.js"), ("GET", "/static/locale.js"),
        ("GET", "/api/dashboard"), ("GET", "/api/orders"), ("GET", "/api/cases"),
        ("GET", "/api/cases/missing"), ("POST", "/api/cases"), ("POST", "/api/simulate"),
        ("POST", "/api/simulate-policy"), ("POST", "/api/cases/missing/review"),
        ("GET", "/api/policy"), ("PUT", "/api/policy"), ("POST", "/api/demo/reset"), ("GET", "/docs"),
    ]
    for method, path in routes:
        response = hosted.request(method, path)
        assert response.status_code == 401, path
        assert response.headers["cache-control"] == "no-store"
    assert hosted.get("/", auth=("demo", "wrong")).status_code == 401
    assert hosted.get("/", auth=AUTH).status_code == 200
    assert hosted.get("/static/locale.js", auth=AUTH).status_code == 200
    assert "frame-ancestors 'none'" in hosted.get("/", auth=AUTH).headers["content-security-policy"]
    for method, path in [
        ("PUT", "/api/policy"), ("POST", "/api/demo/reset"), ("GET", "/docs"),
        ("GET", "/openapi.json"), ("GET", "/app/server.py"),
        ("GET", "/data/returns.sqlite3"), ("GET", "/.env"),
    ]:
        assert hosted.request(method, path, auth=AUTH).status_code == 404, path


def test_hosted_writes_are_synthetic_and_require_same_origin_header(hosted):
    order = hosted.get("/api/orders", auth=AUTH).json()["orders"][0]["order_number"]
    payload = {"order_number": order, "reason": "other", "preferred_language": "ar"}
    assert hosted.post("/api/cases", auth=AUTH, json=payload).status_code == 403
    assert hosted.post("/api/cases", auth=AUTH, headers=WRITE,
                       json={**payload, "customer_note": "private input"}).status_code == 400
    response = hosted.post("/api/cases", auth=AUTH, headers=WRITE, json=payload)
    assert response.status_code == 201
    case = response.json()["case"]
    assert case["recommended_action"] == "REVIEW_MERCHANT_POLICY"
    url = f"/api/cases/{case['case_id']}/review"
    assert hosted.post(url, auth=AUTH, headers=WRITE,
                       json={"decision": "ESCALATE", "response_text": "private input"}).status_code == 400
    assert hosted.post(url, auth=AUTH, headers=WRITE, json={"decision": "ESCALATE"}).status_code == 200

    assert hosted.post("/api/simulate", auth=AUTH, json=payload).status_code == 403
    assert hosted.post("/api/simulate", auth=AUTH, headers=WRITE,
                       json={**payload, "customer_note": "private input"}).status_code == 400
    sim_ok = hosted.post("/api/simulate", auth=AUTH, headers=WRITE, json=payload)
    assert sim_ok.status_code == 200
    assert sim_ok.json()["simulation"]["recommended_action"] == "REVIEW_MERCHANT_POLICY"

    policy = hosted.get("/api/policy", auth=AUTH).json()["policy"]
    assert hosted.post("/api/simulate-policy", auth=AUTH, json={**policy, "return_window_days": 30}).status_code == 403
    pol_sim = hosted.post("/api/simulate-policy", auth=AUTH, headers=WRITE, json={**policy, "return_window_days": 30})
    assert pol_sim.status_code == 200
    assert pol_sim.json()["simulation"]["policy"]["return_window_days"] == 30


def test_expiry_and_revocation(hosted, monkeypatch):
    assert hosted.get("/api/cases", auth=AUTH).status_code == 200
    for start in [datetime.now(timezone.utc) - timedelta(hours=48),
                  datetime.now(timezone.utc) + timedelta(hours=1)]:
        monkeypatch.setenv("DEMO_ACCESS_START_UTC", start.isoformat())
        assert hosted.get("/api/cases", auth=AUTH).status_code == 403
    monkeypatch.setenv("DEMO_ACCESS_START_UTC", datetime.now(timezone.utc).isoformat())
    monkeypatch.setenv("DEMO_ACCESS_ENABLED", "false")
    assert hosted.get("/api/cases", auth=AUTH).status_code == 403
    monkeypatch.setenv("DEMO_ACCESS_ENABLED", "true")
    monkeypatch.delenv("DEMO_ACCESS_PASSWORD")
    assert hosted.get("/api/cases", auth=AUTH).status_code == 403
