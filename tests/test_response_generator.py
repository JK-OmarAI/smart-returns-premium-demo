from app.policy_engine import PolicyEvaluation, load_policy
from app.response_generator import generate_response_drafts


def test_bilingual_drafts_contain_order_and_currency():
    policy = load_policy()
    order = {
        "customer_name": "Salma (Synthetic)",
        "order_number": "SYN-9001",
        "item_name": "Linen Blazer",
    }
    ev = PolicyEvaluation(
        eligibility="EXCHANGE_RECOMMENDED",
        recommended_action="OFFER_EXCHANGE",
        priority="NORMAL",
        rule_checks=[],
        financial_impact={
            "order_amount": 1000.0,
            "refund_exposure": 1000.0,
            "restocking_fee": 0.0,
            "exchange_credit": 1100.0,
            "net_retained_if_exchanged": 1000.0,
        },
        summary_reason="Exchange fit",
    )
    drafts = generate_response_drafts(order, {"preferred_language": "ar"}, ev, policy)
    assert "SYN-9001" in drafts["draft_en"]
    assert "1100 EGP" in drafts["draft_en"]
    assert "SYN-9001" in drafts["draft_ar"]
    assert "1100 EGP" in drafts["draft_ar"]
    assert drafts["primary_draft"] == drafts["draft_ar"]
