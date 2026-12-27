from datetime import datetime, timedelta, timezone
import pytest

from app.policy_engine import evaluate_return_request, load_policy


def _order(days_ago=3, category="Apparel", amount=1000.0):
    delivered = (datetime.now(timezone.utc) - timedelta(days=days_ago)).isoformat()
    return {
        "order_number": "SYN-TEST-1",
        "customer_name": "Test Customer",
        "item_name": "Test Jacket",
        "item_category": category,
        "order_amount": amount,
        "delivered_at": delivered,
    }


def test_eligible_standard_return():
    policy = load_policy()
    ev = evaluate_return_request(
        _order(days_ago=4, amount=1200),
        {"reason": "changed_mind", "item_condition": "unworn_with_tags", "has_photo_evidence": False},
        policy,
    )
    assert ev.eligibility == "ELIGIBLE"
    assert ev.recommended_action == "APPROVE_RETURN"
    assert ev.financial_impact["refund_exposure"] == 1200.0


def test_exchange_recommended_for_wrong_size():
    policy = load_policy()
    ev = evaluate_return_request(
        _order(days_ago=2, amount=2000),
        {"reason": "wrong_size", "item_condition": "unworn_with_tags", "prefers_exchange": True},
        policy,
    )
    assert ev.eligibility == "EXCHANGE_RECOMMENDED"
    assert ev.recommended_action == "OFFER_EXCHANGE"
    assert ev.financial_impact["exchange_credit"] == 2200.0


def test_ineligible_after_window_expires():
    policy = load_policy()
    ev = evaluate_return_request(
        _order(days_ago=25, amount=900),
        {"reason": "changed_mind", "item_condition": "unopened"},
        policy,
    )
    assert ev.eligibility == "INELIGIBLE"
    assert ev.recommended_action == "DECLINE_POLICY"
    assert any(not c["passed"] and c["rule"] == "Return Window" for c in ev.rule_checks)


def test_ineligible_final_sale_category():
    policy = load_policy()
    ev = evaluate_return_request(
        _order(days_ago=2, category="Final Sale", amount=500),
        {"reason": "changed_mind", "item_condition": "unopened"},
        policy,
    )
    assert ev.eligibility == "INELIGIBLE"
    assert ev.recommended_action == "DECLINE_POLICY"
    assert any(not c["passed"] and c["rule"] == "Category Eligibility" for c in ev.rule_checks)


def test_missing_photo_triggers_conditional_review():
    policy = load_policy()
    ev = evaluate_return_request(
        _order(days_ago=3, amount=800),
        {"reason": "damaged_in_transit", "item_condition": "defective_reported", "has_photo_evidence": False},
        policy,
    )
    assert ev.eligibility == "CONDITIONAL_REVIEW"
    assert ev.recommended_action == "REQUEST_EVIDENCE"


def test_high_value_order_escalates():
    policy = load_policy()
    ev = evaluate_return_request(
        _order(days_ago=5, amount=4500),
        {"reason": "color_mismatch", "item_condition": "unworn_with_tags", "has_photo_evidence": True},
        policy,
    )
    assert ev.eligibility == "CONDITIONAL_REVIEW"
    assert ev.recommended_action == "ESCALATE_HIGH_VALUE"
    assert ev.priority == "HIGH"

@pytest.mark.parametrize("reason,condition", [
    ("defective_item", "unopened"),
    ("manufacturing_defect", "defective_reported"),
    ("changed_mind", "defective_reported"),
    ("other", "unopened"),
])
def test_policy_exceptions_require_review_before_standard_decline(reason, condition):
    policy = load_policy()
    ev = evaluate_return_request(
        _order(days_ago=30, category="Final Sale", amount=4500),
        {"reason": reason, "item_condition": condition, "has_photo_evidence": True},
        policy,
    )
    assert ev.eligibility == "CONDITIONAL_REVIEW"
    assert ev.recommended_action == "REVIEW_MERCHANT_POLICY"
    assert ev.priority == "HIGH"
