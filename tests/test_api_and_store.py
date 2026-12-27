from collections import Counter
from contextlib import contextmanager
from datetime import datetime, timedelta, timezone
import importlib
from pathlib import Path
import shutil
import sqlite3
import uuid

import pytest
from fastapi.testclient import TestClient


def test_existing_pending_claim_gets_neutral_draft_on_startup(monkeypatch):
    with _isolated_client(monkeypatch) as client:
        from app import store

        with store.db_conn() as con, con:
            case_id = con.execute(
                "SELECT case_id FROM return_cases WHERE order_number = 'SYN-1004'"
            ).fetchone()[0]
            con.execute("UPDATE return_cases SET reason = 'defective_item' WHERE case_id = ?", (case_id,))
        assert client.get(f"/api/cases/{case_id}").json()["case"]["recommended_action"] == "DECLINE_POLICY"

        from app import server
        for _ in range(2):
            with TestClient(server.app) as restarted:
                case = restarted.get(f"/api/cases/{case_id}").json()["case"]
                assert case["recommended_action"] == "REVIEW_MERCHANT_POLICY"
                assert case["status"] == "PENDING_HUMAN_REVIEW"
                assert "reviewing the details" in case["draft_en"]
                assert "يراجع فريقنا" in case["draft_ar"]
                assert [e["event_type"] for e in case["events"]].count("POLICY_REVIEW_REQUIRED") == 1


@contextmanager
def _isolated_client(monkeypatch):
    project_root = Path(__file__).resolve().parent.parent
    test_dir = project_root / ".tmp_test_data" / uuid.uuid4().hex[:8]
    test_dir.mkdir(parents=True, exist_ok=True)
    monkeypatch.setenv("SMART_RETURNS_DATA_DIR", str(test_dir))
    import app.config as cfg
    import app.policy_engine as pe
    import app.store as st
    import app.server as srv

    importlib.reload(cfg)
    importlib.reload(pe)
    importlib.reload(st)
    importlib.reload(srv)
    try:
        with TestClient(srv.app) as client:
            yield client
    finally:
        shutil.rmtree(test_dir, ignore_errors=True)
        try:
            test_dir.parent.rmdir()  # Never remove another concurrent test sandbox.
        except OSError:
            pass


def test_health_and_seeded_dashboard(monkeypatch):
    with _isolated_client(monkeypatch) as client:
        r = client.get("/health")
        assert r.status_code == 200
        assert r.json()["status"] == "ok"

        dash = client.get("/api/dashboard").json()
        assert dash["summary"]["total_cases"] == 6
        assert dash["summary"]["pending_human_review"] == 6


def test_chart_totals_reconcile_to_current_cases(monkeypatch):
    with _isolated_client(monkeypatch) as client:
        def verify():
            summary = client.get("/api/dashboard").json()["summary"]
            cases = client.get("/api/cases").json()["cases"]
            assert summary["by_reason"] == dict(Counter(case["reason"] for case in cases))
            assert summary["by_eligibility"] == dict(Counter(case["eligibility"] for case in cases))
            breakdown = summary["financial_by_eligibility"]
            for eligibility, amounts in breakdown.items():
                matching = [case["financial_impact"] for case in cases if case["eligibility"] == eligibility]
                expected_refunds = sum(x["refund_exposure"] for x in matching if eligibility != "INELIGIBLE")
                expected_exchange = sum(x["net_retained_if_exchanged"] for x in matching
                                        if eligibility in {"EXCHANGE_RECOMMENDED", "CONDITIONAL_REVIEW"})
                assert amounts == {"refund_exposure": round(expected_refunds, 2),
                                   "exchange_retention": round(expected_exchange, 2)}
            assert sum(row["refund_exposure"] for row in breakdown.values()) == summary["refund_exposure_total"]
            assert sum(row["exchange_retention"] for row in breakdown.values()) == summary["exchange_retention_potential"]
            return summary

        verify()
        response = client.post("/api/cases", json={"order_number": "SYN-1004", "reason": "defective_item"})
        assert response.status_code == 201
        assert verify()["by_reason"]["defective_item"] == 1


def test_intake_and_human_review_lifecycle(monkeypatch):
    with _isolated_client(monkeypatch) as client:
        create_res = client.post(
            "/api/cases",
            json={
                "order_number": "SYN-1007",
                "reason": "wrong_size",
                "item_condition": "unworn_with_tags",
                "prefers_exchange": True,
                "preferred_language": "en",
                "customer_note": "Swap L for XL please.",
            },
        )
        assert create_res.status_code == 201
        case = create_res.json()["case"]
        assert case["eligibility"] == "EXCHANGE_RECOMMENDED"
        assert case["status"] == "PENDING_HUMAN_REVIEW"

        rev = client.post(
            f"/api/cases/{case['case_id']}/review",
            json={
                "decision": "CONVERT_TO_EXCHANGE",
                "response_text": "Approved exchange for XL with +10% credit.",
                "reviewer_note": "Verified XL stock available.",
            },
        )
        assert rev.status_code == 200
        updated = rev.json()["case"]
        assert updated["status"] == "EXCHANGE_APPROVED"
        assert updated["approved_response"] == "Approved exchange for XL with +10% credit."
        assert len(updated["events"]) == 2


def test_policy_update_and_reset(monkeypatch):
    with _isolated_client(monkeypatch) as client:
        baseline = client.get("/api/policy").json()["policy"]
        changed = {**baseline, "return_window_days": 30, "exchange_bonus_percent": 15}
        put = client.put("/api/policy", json=changed)
        assert put.status_code == 200
        assert put.json()["policy"] == changed

        for _ in range(2):
            reset = client.post("/api/demo/reset")
            assert reset.status_code == 200
            assert reset.json()["summary"]["total_cases"] == 6
            assert client.get("/api/policy").json()["policy"] == baseline
            cases = {c["order_number"]: c for c in client.get("/api/cases").json()["cases"]}
            assert cases["SYN-1002"]["financial_impact"]["exchange_credit"] == 2420.0
            assert cases["SYN-1003"]["recommended_action"] == "DECLINE_POLICY"


def test_seeded_demo_ages_stay_stable_after_restart(monkeypatch):
    with _isolated_client(monkeypatch) as client:
        from app import server, store

        payload = {"order_number": "SYN-1002", "reason": "wrong_size"}
        initial = client.post("/api/simulate", json=payload).json()["simulation"]
        assert initial["days_since_delivery"] == 3
        original = client.get("/api/cases", params={"q": "SYN-1002"}).json()["cases"][0]

        with store.db_conn() as con, con:
            con.execute(
                "UPDATE return_cases SET rule_checks_json = json_remove(rule_checks_json, '$[0].days_since_delivery') "
                "WHERE case_id = ?",
                (original["case_id"],),
            )
        _advance_clock(monkeypatch, 40)

        with TestClient(server.app) as restarted:
            legacy = restarted.get(f"/api/cases/{original['case_id']}").json()["case"]
            assert legacy["days_since_delivery"] == 3
            assert legacy["recommended_action"] == "OFFER_EXCHANGE"

            sim = restarted.post("/api/simulate", json=payload).json()["simulation"]
            assert sim["recommended_action"] == "OFFER_EXCHANGE"
            assert sim["days_since_delivery"] == 3
            orders = {order["order_number"]: order for order in restarted.get("/api/orders").json()["orders"]}
            assert orders["SYN-1002"]["days_since_delivery"] == 3

            late = restarted.post("/api/simulate", json={"order_number": "SYN-1003", "reason": "changed_mind"})
            assert late.json()["simulation"]["recommended_action"] == "DECLINE_POLICY"
            assert late.json()["simulation"]["days_since_delivery"] == 21

            policy = restarted.get("/api/policy").json()["policy"]
            candidate = {**policy, "return_window_days": 2}
            what_if = restarted.post("/api/simulate-policy", json=candidate).json()["simulation"]
            shift = next(s for s in what_if["case_shifts"] if s["case_id"] == original["case_id"])
            assert shift["after_action"] == "DECLINE_POLICY"


def _advance_clock(monkeypatch, days):
    from app import policy_engine, store

    future = datetime.now(timezone.utc) + timedelta(days=days)

    class FutureDateTime(datetime):
        @classmethod
        def now(cls, tz=None):
            return future.astimezone(tz) if tz is not None else future.replace(tzinfo=None)

    monkeypatch.setattr(policy_engine, "datetime", FutureDateTime)
    monkeypatch.setattr(store, "datetime", FutureDateTime)


def test_ordinary_intake_uses_calendar_for_aged_fixture(monkeypatch):
    with _isolated_client(monkeypatch) as client:
        _advance_clock(monkeypatch, 40)
        response = client.post("/api/cases", json={"order_number": "SYN-1002", "reason": "wrong_size"})
        assert response.status_code == 201
        case = response.json()["case"]
        assert (case["recommended_action"], case["days_since_delivery"]) == ("DECLINE_POLICY", 43)
        stored = client.get(f"/api/cases/{case['case_id']}").json()["case"]
        assert stored["days_since_delivery"] == 43


def test_fixture_id_collision_uses_calendar_and_prevents_reset(monkeypatch):
    with _isolated_client(monkeypatch) as client:
        from app import server, store

        all_orders = client.get("/api/orders").json()["orders"]
        original = next(order for order in all_orders if order["order_number"] == "SYN-1002")
        values = [original[key] for key in (
            "order_number", "customer_name", "customer_email", "customer_phone", "item_name",
            "item_category", "order_amount", "delivered_at", "channel",
        )]
        with store.db_conn() as con, con:
            con.execute("DELETE FROM return_cases WHERE order_number = 'SYN-1002'")
            con.execute("DELETE FROM synthetic_orders WHERE order_number = 'SYN-1002'")
            con.execute("INSERT INTO synthetic_orders VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)", values)
            con.execute("UPDATE synthetic_orders SET item_name = ? WHERE order_number = 'SYN-1005'",
                        ("Unrelated synthetic record",))
        _advance_clock(monkeypatch, 40)
        with TestClient(server.app) as restarted:
            for order, reason, condition, age, action in (
                ("SYN-1002", "wrong_size", "unworn_with_tags", 43, "DECLINE_POLICY"),
                ("SYN-1005", "damaged_in_transit", "defective_reported", 45, "REVIEW_MERCHANT_POLICY"),
            ):
                simulation = restarted.post("/api/simulate", json={
                    "order_number": order, "reason": reason, "item_condition": condition,
                }).json()["simulation"]
                assert (simulation["recommended_action"], simulation["days_since_delivery"]) == (action, age)
                display = next(o for o in restarted.get("/api/orders").json()["orders"] if o["order_number"] == order)
                assert display["days_since_delivery"] is None
            snapshot = [restarted.get(path).json() for path in ("/api/policy", "/api/orders", "/api/cases")]
            assert restarted.post("/api/demo/reset").status_code == 409
            assert [restarted.get(path).json() for path in ("/api/policy", "/api/orders", "/api/cases")] == snapshot


def test_legacy_data_retains_saved_policy_and_calendar_age(monkeypatch):
    with _isolated_client(monkeypatch) as client:
        from app import policy_engine, server, store

        legacy = {**client.get("/api/policy").json()["policy"], "exchange_bonus_percent": 15}
        policy_engine.save_policy(legacy)
        with store.db_conn() as con, con:
            con.execute("DROP TABLE seeded_fixtures")
            con.execute("DROP TABLE demo_policy")
        _advance_clock(monkeypatch, 40)

        with TestClient(server.app) as restarted:
            assert restarted.get("/api/policy").json()["policy"] == legacy
            result = restarted.post("/api/simulate", json={
                "order_number": "SYN-1002", "reason": "wrong_size",
            }).json()["simulation"]
            assert (result["recommended_action"], result["days_since_delivery"]) == ("DECLINE_POLICY", 43)
            assert restarted.post("/api/demo/reset").status_code == 409
            assert restarted.get("/api/dashboard").json()["summary"]["total_cases"] == 6

            changed = {**legacy, "exchange_bonus_percent": 20}
            assert restarted.put("/api/policy", json=changed).status_code == 200
            assert policy_engine.load_policy() == legacy
            assert restarted.get("/api/policy").json()["policy"] == changed


@pytest.mark.parametrize("when", ["delete", "insert"])
def test_reset_rolls_back_policy_cases_and_events_on_failure(monkeypatch, when):
    with _isolated_client(monkeypatch) as client:
        from app import store

        baseline = client.get("/api/policy").json()["policy"]
        changed = {**baseline, "return_window_days": 30, "exchange_bonus_percent": 15}
        assert client.put("/api/policy", json=changed).status_code == 200
        extra = client.post("/api/cases", json={"order_number": "SYN-1002", "reason": "wrong_size"}).json()["case"]
        cases = client.get("/api/cases").json()["cases"]
        orders = client.get("/api/orders").json()["orders"]
        detail = client.get(f"/api/cases/{extra['case_id']}").json()
        trigger = {
            "delete": "BEFORE DELETE ON return_cases",
            "insert": "BEFORE INSERT ON return_cases WHEN NEW.order_number = 'SYN-1002'",
        }[when]
        with store.db_conn() as con, con:
            con.execute(f"CREATE TRIGGER reset_failure {trigger} BEGIN SELECT RAISE(ABORT, 'injected'); END")
        with pytest.raises(sqlite3.IntegrityError, match="injected"):
            client.post("/api/demo/reset")
        assert client.get("/api/policy").json()["policy"] == changed
        assert client.get("/api/cases").json()["cases"] == cases
        assert client.get("/api/orders").json()["orders"] == orders
        assert client.get(f"/api/cases/{extra['case_id']}").json() == detail
        with store.db_conn() as con, con:
            con.execute("DROP TRIGGER reset_failure")
        assert client.post("/api/demo/reset").status_code == 200
        assert client.get("/api/policy").json()["policy"] == baseline
        assert client.get("/api/dashboard").json()["summary"]["total_cases"] == 6


def test_unknown_order_and_case_return_404(monkeypatch):
    with _isolated_client(monkeypatch) as client:
        r1 = client.post("/api/cases", json={"order_number": "SYN-9999", "reason": "changed_mind"})
        assert r1.status_code == 404
        r2 = client.get("/api/cases/RET-DOESNOTEXIST")
        assert r2.status_code == 404


def test_live_case_simulation_does_not_persist(monkeypatch):
    with _isolated_client(monkeypatch) as client:
        before_count = client.get("/api/dashboard").json()["summary"]["total_cases"]
        sim_res = client.post(
            "/api/simulate",
            json={
                "order_number": "SYN-1002",
                "reason": "wrong_size",
                "item_condition": "unworn_with_tags",
                "prefers_exchange": True,
                "preferred_language": "ar",
            },
        )
        assert sim_res.status_code == 200
        sim = sim_res.json()["simulation"]
        assert sim["eligibility"] == "EXCHANGE_RECOMMENDED"
        assert sim["recommended_action"] == "OFFER_EXCHANGE"
        assert sim["financial_impact"]["exchange_credit"] == 2420.0
        assert "SYN-1002" in sim["draft_ar"]
        assert client.get("/api/dashboard").json()["summary"]["total_cases"] == before_count


def test_policy_what_if_simulation_does_not_mutate_policy(monkeypatch):
    with _isolated_client(monkeypatch) as client:
        active = client.get("/api/policy").json()["policy"]
        candidate = {**active, "return_window_days": 30, "exchange_bonus_percent": 20}
        res = client.post("/api/simulate-policy", json=candidate)
        assert res.status_code == 200
        sim = res.json()["simulation"]
        assert sim["deltas"]["changed_cases_count"] >= 1
        assert any(s["order_number"] == "SYN-1003" and s["after_eligibility"] == "ELIGIBLE" for s in sim["case_shifts"])
        assert client.get("/api/policy").json()["policy"]["return_window_days"] == active["return_window_days"]

def test_api_stale_version_and_closed_case_return_conflict(monkeypatch):
    with _isolated_client(monkeypatch) as client:
        from app import store
        cid = store.list_cases(q="SYN-1001")[0]["case_id"]
        url = f"/api/cases/{cid}/review"
        snapshot = store.get_case(cid)
        a = dict(decision="ESCALATE", expected_version=snapshot["review_version"])
        result = client.post(url, json=a)
        assert result.status_code == 200
        assert client.post(url, json=a).status_code == 409
        assert client.post(url, json=dict(decision="CLOSE")).status_code == 200
        assert client.post(url, json=dict(decision="DECLINE")).status_code == 409
        assert len(store.get_case(cid)["events"]) == len(snapshot["events"])+2
