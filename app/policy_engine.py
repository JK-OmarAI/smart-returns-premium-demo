"""Deterministic, configurable return policy validation engine."""
from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime, timezone
import json
from pathlib import Path
from typing import Any

from app.config import ACTIVE_POLICY_PATH, DEFAULT_POLICY_PATH

STANDARD_REASONS = {"changed_mind", "wrong_size", "style_preference", "color_mismatch"}
TRANSIT_REASONS = {"damaged_in_transit", "wrong_item_received"}
DEFECT_REASONS = {"defective_item", "manufacturing_defect"}
INTAKE_REASONS = STANDARD_REASONS | TRANSIT_REASONS | DEFECT_REASONS | {"other"}
INTAKE_CONDITIONS = {"unopened", "unworn_with_tags", "defective_reported", "used_missing_tags"}


@dataclass(frozen=True)
class PolicyEvaluation:
    eligibility: str
    recommended_action: str
    priority: str
    rule_checks: list[dict[str, Any]]
    financial_impact: dict[str, float]
    summary_reason: str


def load_policy(path: Path | None = None) -> dict[str, Any]:
    """Load active policy or fall back to default policy."""
    target = path or (ACTIVE_POLICY_PATH if ACTIVE_POLICY_PATH.exists() else DEFAULT_POLICY_PATH)
    with target.open("r", encoding="utf-8") as fh:
        data = json.load(fh)
    return _normalize_policy(data)


def save_policy(policy: dict[str, Any], path: Path | None = None) -> dict[str, Any]:
    """Validate and persist updated merchant return policy."""
    normalized = _normalize_policy(policy)
    target = path or ACTIVE_POLICY_PATH
    target.parent.mkdir(parents=True, exist_ok=True)
    with target.open("w", encoding="utf-8") as fh:
        json.dump(normalized, fh, indent=2, ensure_ascii=False)
    return normalized


def _normalize_policy(data: dict[str, Any]) -> dict[str, Any]:
    window = int(data.get("return_window_days", 14))
    exchange_bonus = float(data.get("exchange_bonus_percent", 10))
    restocking_fee = float(data.get("restocking_fee_percent", 0))
    high_value = float(data.get("high_value_threshold", 3000))
    auto_max = float(data.get("auto_approve_max_amount", 1500))

    if window < 1 or window > 365:
        raise ValueError("return_window_days must be between 1 and 365")
    if not 0 <= exchange_bonus <= 50:
        raise ValueError("exchange_bonus_percent must be between 0 and 50")
    if not 0 <= restocking_fee <= 50:
        raise ValueError("restocking_fee_percent must be between 0 and 50")
    if high_value < 0 or auto_max < 0:
        raise ValueError("monetary thresholds must be non-negative")

    return {
        "merchant_name": str(data.get("merchant_name", "Demo Store (Synthetic)")).strip() or "Demo Store (Synthetic)",
        "currency": str(data.get("currency", "EGP")).strip() or "EGP",
        "return_window_days": window,
        "exchange_bonus_percent": round(exchange_bonus, 2),
        "restocking_fee_percent": round(restocking_fee, 2),
        "high_value_threshold": round(high_value, 2),
        "auto_approve_max_amount": round(auto_max, 2),
        "final_sale_categories": [str(x).strip() for x in data.get("final_sale_categories", []) if str(x).strip()],
        "require_photo_reasons": [str(x).strip() for x in data.get("require_photo_reasons", []) if str(x).strip()],
        "allowed_conditions": [str(x).strip() for x in data.get("allowed_conditions", []) if str(x).strip()],
        "human_review_required": bool(data.get("human_review_required", True)),
    }


def _days_since_delivery(delivered_at: str, requested_at: str | None = None) -> int:
    delivered_dt = datetime.fromisoformat(delivered_at.replace("Z", "+00:00"))
    if delivered_dt.tzinfo is None:
        delivered_dt = delivered_dt.replace(tzinfo=timezone.utc)
    if requested_at:
        req_dt = datetime.fromisoformat(requested_at.replace("Z", "+00:00"))
        if req_dt.tzinfo is None:
            req_dt = req_dt.replace(tzinfo=timezone.utc)
    else:
        req_dt = datetime.now(timezone.utc)
    return max(0, (req_dt.date() - delivered_dt.date()).days)


def evaluate_return_request(
    order: dict[str, Any],
    request_data: dict[str, Any],
    policy: dict[str, Any],
    *,
    days_since_delivery: int | None = None,
) -> PolicyEvaluation:
    """Evaluate a synthetic return request against configurable merchant rules."""
    checks: list[dict[str, Any]] = []
    amount = float(order.get("order_amount", 0.0))
    category = str(order.get("item_category", "")).strip()
    reason = str(request_data.get("reason", "")).strip().lower()
    condition = str(request_data.get("item_condition", "")).strip().lower()
    has_photo = bool(request_data.get("has_photo_evidence", False))
    prefers_exchange = bool(request_data.get("prefers_exchange", False))
    days_elapsed = days_since_delivery
    if days_elapsed is None:
        days_elapsed = _days_since_delivery(str(order["delivered_at"]), request_data.get("requested_at"))

    window_days = int(policy["return_window_days"])
    within_window = days_elapsed <= window_days
    checks.append({
        "rule": "Return Window",
        "passed": within_window,
        "days_since_delivery": days_elapsed,
        "detail": f"{days_elapsed} days since delivery (limit: {window_days} days).",
    })

    final_sale_lower = {c.lower() for c in policy.get("final_sale_categories", [])}
    category_ok = category.lower() not in final_sale_lower
    checks.append({
        "rule": "Category Eligibility",
        "passed": category_ok,
        "detail": (
            f"Category '{category}' is eligible."
            if category_ok
            else f"Category '{category}' is marked Final Sale / Non-Returnable."
        ),
    })

    allowed_conditions = {c.lower() for c in policy.get("allowed_conditions", [])}
    condition_ok = (not allowed_conditions) or (condition.lower() in allowed_conditions)
    checks.append({
        "rule": "Item Condition",
        "passed": condition_ok,
        "detail": (
            f"Reported condition '{condition}' meets policy."
            if condition_ok
            else f"Reported condition '{condition}' requires manual exception review."
        ),
    })

    evidence_reason = "defective_item" if reason == "manufacturing_defect" else reason
    needs_photo = evidence_reason in {r.lower() for r in policy.get("require_photo_reasons", [])}
    photo_ok = (not needs_photo) or has_photo
    checks.append({
        "rule": "Evidence / Photo Requirement",
        "passed": photo_ok,
        "detail": (
            "Photo evidence provided."
            if (needs_photo and has_photo)
            else ("No photo required for this reason." if not needs_photo else "Photo evidence missing for damage/defect claim.")
        ),
    })

    high_value_limit = float(policy["high_value_threshold"])
    is_high_value = amount >= high_value_limit
    checks.append({
        "rule": "Value Threshold",
        "passed": not is_high_value,
        "detail": (
            f"Order value {amount:.0f} {policy['currency']} is below high-value threshold ({high_value_limit:.0f})."
            if not is_high_value
            else f"Order value {amount:.0f} {policy['currency']} meets/exceeds high-value threshold ({high_value_limit:.0f}); supervisor review advised."
        ),
    })

    restocking_pct = float(policy.get("restocking_fee_percent", 0.0))
    exchange_bonus_pct = float(policy.get("exchange_bonus_percent", 10.0))
    restocking_fee = round(amount * (restocking_pct / 100.0), 2) if (within_window and category_ok) else 0.0
    refund_exposure = round(max(0.0, amount - restocking_fee), 2)
    exchange_credit = round(amount * (1.0 + exchange_bonus_pct / 100.0), 2)
    net_retained = round(amount, 2)

    financial = {
        "order_amount": round(amount, 2),
        "refund_exposure": refund_exposure,
        "restocking_fee": restocking_fee,
        "exchange_credit": exchange_credit,
        "net_retained_if_exchanged": net_retained,
    }

    standard_exclusion = not within_window or not category_ok
    if (
        reason not in STANDARD_REASONS | TRANSIT_REASONS
        or (condition == "defective_reported" and reason not in TRANSIT_REASONS)
        or (standard_exclusion and (reason in TRANSIT_REASONS or not condition_ok))
    ):
        summary = "A reviewer must confirm how the merchant's policy applies to this claim."
        checks.append({"rule": "Merchant Policy Exception", "passed": False, "detail": summary})
        return PolicyEvaluation(
            eligibility="CONDITIONAL_REVIEW",
            recommended_action="REVIEW_MERCHANT_POLICY",
            priority="HIGH" if is_high_value else "NORMAL",
            rule_checks=checks,
            financial_impact=financial,
            summary_reason=summary,
        )

    if not category_ok:
        return PolicyEvaluation(
            eligibility="INELIGIBLE",
            recommended_action="DECLINE_POLICY",
            priority="HIGH" if is_high_value else "NORMAL",
            rule_checks=checks,
            financial_impact=financial,
            summary_reason=f"Item category '{category}' is non-returnable under current policy.",
        )

    if not within_window:
        return PolicyEvaluation(
            eligibility="INELIGIBLE",
            recommended_action="DECLINE_POLICY",
            priority="HIGH" if is_high_value else "NORMAL",
            rule_checks=checks,
            financial_impact=financial,
            summary_reason=f"Return requested {days_elapsed} days after delivery (exceeds {window_days}-day window).",
        )

    if not photo_ok or not condition_ok:
        return PolicyEvaluation(
            eligibility="CONDITIONAL_REVIEW",
            recommended_action="REQUEST_EVIDENCE",
            priority="HIGH" if is_high_value else "NORMAL",
            rule_checks=checks,
            financial_impact=financial,
            summary_reason="Eligible window/category, but missing photo evidence or non-standard item condition.",
        )

    if is_high_value:
        return PolicyEvaluation(
            eligibility="CONDITIONAL_REVIEW",
            recommended_action="ESCALATE_HIGH_VALUE",
            priority="HIGH",
            rule_checks=checks,
            financial_impact=financial,
            summary_reason=f"High-value order ({amount:.0f} {policy['currency']}); recommend VIP exchange offer with supervisor sign-off.",
        )

    if prefers_exchange or reason in {"wrong_size", "style_preference", "color_mismatch"}:
        return PolicyEvaluation(
            eligibility="EXCHANGE_RECOMMENDED",
            recommended_action="OFFER_EXCHANGE",
            priority="NORMAL",
            rule_checks=checks,
            financial_impact=financial,
            summary_reason=f"Eligible return with high exchange fit; offer +{exchange_bonus_pct:.0f}% store credit ({exchange_credit:.0f} {policy['currency']}).",
        )

    return PolicyEvaluation(
        eligibility="ELIGIBLE",
        recommended_action="APPROVE_RETURN",
        priority="NORMAL",
        rule_checks=checks,
        financial_impact=financial,
        summary_reason="All policy checks passed; ready for human-reviewed approval.",
    )
