"""SQLite persistence and synthetic demo seeding for Smart Returns Automation."""
from __future__ import annotations

from contextlib import contextmanager
from datetime import datetime, timedelta, timezone
from functools import lru_cache
import hashlib
import json
from pathlib import Path
import sqlite3
from typing import Any
import uuid

from app.config import DB_PATH, DEFAULT_POLICY_PATH, PROJECT_ROOT
from app.policy_engine import (
    _days_since_delivery,
    _normalize_policy,
    evaluate_return_request,
    load_policy,
)
from app.response_generator import generate_response_drafts

SYNTHETIC_ORDERS_PATH = PROJECT_ROOT / "data" / "synthetic_orders.json"


@lru_cache(maxsize=1)
def _demo_orders() -> dict[str, dict[str, Any]]:
    with SYNTHETIC_ORDERS_PATH.open("r", encoding="utf-8") as fh:
        return {order["order_number"]: order for order in json.load(fh)}


class DemoResetConflict(ValueError):
    """The current order set is not verified demo data."""


_PREVIEW_ORDERS = """
    SELECT o.*, f.snapshot_sha256
    FROM synthetic_orders o
    LEFT JOIN seeded_fixtures f USING (order_number)
"""


def _order_digest(order: dict[str, Any]) -> str:
    return hashlib.sha256(json.dumps(order, sort_keys=True).encode("utf-8")).hexdigest()


def _preview_order(row: sqlite3.Row) -> tuple[dict[str, Any], int | None]:
    order = dict(row)
    fingerprint = order.pop("snapshot_sha256")
    fixture = _demo_orders().get(order["order_number"])
    if fixture is not None and fingerprint == _order_digest(order):
        return order, int(fixture["delivered_days_ago"])
    return order, None


def _recorded_delivery_age(rule_checks: list[dict[str, Any]]) -> int | None:
    return next((check.get("days_since_delivery") for check in rule_checks if check["rule"] == "Return Window"), None)


@contextmanager
def db_conn(db_path: Path | None = None):
    target = db_path or DB_PATH
    target.parent.mkdir(parents=True, exist_ok=True)
    con = sqlite3.connect(target, timeout=5)
    con.row_factory = sqlite3.Row
    con.execute("PRAGMA foreign_keys=ON")
    try:
        yield con
    finally:
        con.close()


def init_db(db_path: Path | None = None) -> None:
    """Create schema if absent."""
    with db_conn(db_path) as con:
        with con:
            con.executescript(
                """
                CREATE TABLE IF NOT EXISTS synthetic_orders (
                    order_number TEXT PRIMARY KEY,
                    customer_name TEXT NOT NULL,
                    customer_email TEXT NOT NULL,
                    customer_phone TEXT NOT NULL,
                    item_name TEXT NOT NULL,
                    item_category TEXT NOT NULL,
                    order_amount REAL NOT NULL,
                    delivered_at TEXT NOT NULL,
                    channel TEXT NOT NULL
                );

                CREATE TABLE IF NOT EXISTS seeded_fixtures (
                    order_number TEXT PRIMARY KEY REFERENCES synthetic_orders(order_number) ON DELETE CASCADE,
                    snapshot_sha256 TEXT NOT NULL
                );

                CREATE TABLE IF NOT EXISTS demo_policy (
                    id INTEGER PRIMARY KEY CHECK (id = 1),
                    policy_json TEXT NOT NULL
                );

                CREATE TABLE IF NOT EXISTS return_cases (
                    case_id TEXT PRIMARY KEY,
                    order_number TEXT NOT NULL REFERENCES synthetic_orders(order_number),
                    reason TEXT NOT NULL,
                    item_condition TEXT NOT NULL,
                    has_photo_evidence INTEGER NOT NULL DEFAULT 0,
                    prefers_exchange INTEGER NOT NULL DEFAULT 0,
                    preferred_language TEXT NOT NULL DEFAULT 'en',
                    customer_note TEXT NOT NULL DEFAULT '',
                    eligibility TEXT NOT NULL,
                    recommended_action TEXT NOT NULL,
                    priority TEXT NOT NULL DEFAULT 'NORMAL',
                    status TEXT NOT NULL DEFAULT 'PENDING_HUMAN_REVIEW',
                    summary_reason TEXT NOT NULL,
                    rule_checks_json TEXT NOT NULL,
                    financial_impact_json TEXT NOT NULL,
                    draft_en TEXT NOT NULL,
                    draft_ar TEXT NOT NULL,
                    approved_response TEXT,
                    reviewer_note TEXT NOT NULL DEFAULT '',
                    created_at TEXT NOT NULL,
                    updated_at TEXT NOT NULL
                );

                CREATE TABLE IF NOT EXISTS case_events (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    case_id TEXT NOT NULL REFERENCES return_cases(case_id) ON DELETE CASCADE,
                    event_type TEXT NOT NULL,
                    actor TEXT NOT NULL,
                    detail TEXT NOT NULL,
                    created_at TEXT NOT NULL
                );
                """
            )


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def _active_policy(con: sqlite3.Connection) -> dict[str, Any]:
    row = con.execute("SELECT policy_json FROM demo_policy WHERE id = 1").fetchone()
    return json.loads(row["policy_json"]) if row is not None else load_policy()


def get_active_policy() -> dict[str, Any]:
    with db_conn() as con:
        return _active_policy(con)


def _write_policy(con: sqlite3.Connection, policy: dict[str, Any]) -> None:
    con.execute(
        "INSERT INTO demo_policy (id, policy_json) VALUES (1, ?) "
        "ON CONFLICT(id) DO UPDATE SET policy_json = excluded.policy_json",
        (json.dumps(policy, ensure_ascii=False),),
    )


def update_active_policy(policy: dict[str, Any]) -> dict[str, Any]:
    normalized = _normalize_policy(policy)
    with db_conn() as con, con:
        _write_policy(con, normalized)
    return normalized


def _insert_fixture_orders(con: sqlite3.Connection) -> None:
    now = datetime.now(timezone.utc)
    for fixture in _demo_orders().values():
        order = fixture.copy()
        age = int(order.pop("delivered_days_ago"))
        order["delivered_at"] = (now - timedelta(days=age)).isoformat()
        order["order_amount"] = float(order["order_amount"])
        inserted = con.execute(
            """
            INSERT OR IGNORE INTO synthetic_orders
                (order_number, customer_name, customer_email, customer_phone, item_name,
                 item_category, order_amount, delivered_at, channel)
            VALUES (:order_number, :customer_name, :customer_email, :customer_phone, :item_name,
                    :item_category, :order_amount, :delivered_at, :channel)
            """,
            order,
        )
        if inserted.rowcount:
            con.execute(
                "INSERT INTO seeded_fixtures (order_number, snapshot_sha256) VALUES (?, ?)",
                (order["order_number"], _order_digest(order)),
            )


def _seed_baseline_cases(con: sqlite3.Connection, policy: dict[str, Any]) -> None:
    demo_requests = [
        {
            "order_number": "SYN-1001",
            "reason": "changed_mind",
            "item_condition": "unworn_with_tags",
            "has_photo_evidence": False,
            "prefers_exchange": False,
            "preferred_language": "en",
            "customer_note": "Fit wasn't quite what I expected, tags still attached.",
        },
        {
            "order_number": "SYN-1002",
            "reason": "wrong_size",
            "item_condition": "unworn_with_tags",
            "has_photo_evidence": False,
            "prefers_exchange": True,
            "preferred_language": "en",
            "customer_note": "Need size 44 instead of 43 if available.",
        },
        {
            "order_number": "SYN-1003",
            "reason": "changed_mind",
            "item_condition": "unopened",
            "has_photo_evidence": False,
            "prefers_exchange": False,
            "preferred_language": "en",
            "customer_note": "Bought as a gift last month, no longer needed.",
        },
        {
            "order_number": "SYN-1004",
            "reason": "style_preference",
            "item_condition": "unopened",
            "has_photo_evidence": False,
            "prefers_exchange": False,
            "preferred_language": "en",
            "customer_note": "Would like to return the archive scarf.",
        },
        {
            "order_number": "SYN-1005",
            "reason": "damaged_in_transit",
            "item_condition": "defective_reported",
            "has_photo_evidence": False,
            "prefers_exchange": False,
            "preferred_language": "en",
            "customer_note": "Box arrived dented and spout has a hairline crack.",
        },
        {
            "order_number": "SYN-1006",
            "reason": "color_mismatch",
            "item_condition": "unworn_with_tags",
            "has_photo_evidence": True,
            "prefers_exchange": True,
            "preferred_language": "ar",
            "customer_note": "اللون أغمق قليلاً من الصورة، أرغب في الاستبدال باللون البني.",
        },
    ]

    for req in demo_requests:
        order, fixture_age = _preview_order(con.execute(
            _PREVIEW_ORDERS + " WHERE o.order_number = ?", (req["order_number"],)
        ).fetchone())
        if fixture_age is not None:
            _insert_return_case(con, order, req, policy, fixture_age=fixture_age)


def seed_demo_data(db_path: Path | None = None, *, force: bool = False) -> dict[str, Any]:
    """Seed packaged fixtures or atomically restore the verified synthetic baseline."""
    init_db(db_path)
    with db_conn(db_path) as con, con:
        con.execute("BEGIN IMMEDIATE")
        if force:
            if any(_preview_order(row)[1] is None for row in con.execute(_PREVIEW_ORDERS)):
                raise DemoResetConflict("Reset requires a verified synthetic-only dataset.")
            policy = load_policy(DEFAULT_POLICY_PATH)
            _write_policy(con, policy)
            con.execute("DELETE FROM return_cases")
            con.execute("DELETE FROM synthetic_orders")
        else:
            policy = _active_policy(con)

        _insert_fixture_orders(con)
        if not con.execute("SELECT 1 FROM return_cases LIMIT 1").fetchone():
            _seed_baseline_cases(con, policy)
        return _dashboard_summary(con)


def list_orders(db_path: Path | None = None) -> list[dict[str, Any]]:
    with db_conn(db_path) as con:
        orders = (_preview_order(row) for row in con.execute(_PREVIEW_ORDERS + " ORDER BY o.order_number"))
        return [{**order, "days_since_delivery": age} for order, age in orders]


def refresh_pending_policy_exceptions() -> None:
    """Replace outdated drafts on pending exceptions and preserve prior review history."""
    with db_conn() as con, con:
        con.execute("BEGIN IMMEDIATE")
        policy = _active_policy(con)
        rows = con.execute(
            """
            SELECT c.*, o.customer_name, o.item_name, o.item_category, o.order_amount, o.delivered_at
            FROM return_cases c JOIN synthetic_orders o ON o.order_number = c.order_number
            WHERE c.status = 'PENDING_HUMAN_REVIEW' AND c.recommended_action != 'REVIEW_MERCHANT_POLICY'
            """
        ).fetchall()
        for row in rows:
            case = _hydrate_case(row)
            evaluation = evaluate_return_request(case, case, policy, days_since_delivery=case["days_since_delivery"])
            if evaluation.recommended_action != "REVIEW_MERCHANT_POLICY":
                continue
            drafts = generate_response_drafts(case, case, evaluation, policy)
            now = _now_iso()
            con.execute(
                """
                UPDATE return_cases
                SET eligibility = ?, recommended_action = ?, priority = ?, summary_reason = ?,
                    rule_checks_json = ?, financial_impact_json = ?, draft_en = ?, draft_ar = ?, updated_at = ?
                WHERE case_id = ?
                """,
                (
                    evaluation.eligibility, evaluation.recommended_action, evaluation.priority,
                    evaluation.summary_reason, json.dumps(evaluation.rule_checks),
                    json.dumps(evaluation.financial_impact), drafts["draft_en"], drafts["draft_ar"],
                    now, case["case_id"],
                ),
            )
            con.execute(
                """
                INSERT INTO case_events (case_id, event_type, actor, detail, created_at)
                VALUES (?, 'POLICY_REVIEW_REQUIRED', 'system', ?, ?)
                """,
                (case["case_id"], evaluation.summary_reason, now),
            )


def create_return_case(
    request_data: dict[str, Any],
    *,
    db_path: Path | None = None,
    policy: dict[str, Any] | None = None,
) -> dict[str, Any]:
    """Persist ordinary intake using the supplied request date or calendar time."""
    order_number = str(request_data.get("order_number", "")).strip()
    if not order_number:
        raise ValueError("order_number is required")

    with db_conn(db_path) as con, con:
        con.execute("BEGIN IMMEDIATE")
        order = con.execute("SELECT * FROM synthetic_orders WHERE order_number = ?", (order_number,)).fetchone()
        if order is None:
            raise KeyError(f"Synthetic order '{order_number}' not found")
        active_policy = policy or _active_policy(con)
        case_id = _insert_return_case(con, dict(order), request_data, active_policy)
        return _get_case(con, case_id)  # type: ignore[return-value]


def _insert_return_case(
    con: sqlite3.Connection,
    order: dict[str, Any],
    request_data: dict[str, Any],
    policy: dict[str, Any],
    *,
    fixture_age: int | None = None,
) -> str:
    evaluation = evaluate_return_request(order, request_data, policy, days_since_delivery=fixture_age)
    drafts = generate_response_drafts(order, request_data, evaluation, policy)
    order_number = order["order_number"]
    case_id = f"RET-{uuid.uuid4().hex[:8].upper()}"
    now = _now_iso()
    lang = drafts["preferred_language"]

    con.execute(
        """
        INSERT INTO return_cases (
            case_id, order_number, reason, item_condition, has_photo_evidence,
            prefers_exchange, preferred_language, customer_note, eligibility,
            recommended_action, priority, status, summary_reason,
            rule_checks_json, financial_impact_json, draft_en, draft_ar,
            approved_response, reviewer_note, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, '', ?, ?)
        """,
        (
            case_id,
            order_number,
            str(request_data.get("reason", "changed_mind")).strip(),
            str(request_data.get("item_condition", "unworn_with_tags")).strip(),
            1 if request_data.get("has_photo_evidence") else 0,
            1 if request_data.get("prefers_exchange") else 0,
            lang,
            str(request_data.get("customer_note", "")).strip(),
            evaluation.eligibility,
            evaluation.recommended_action,
            evaluation.priority,
            "PENDING_HUMAN_REVIEW",
            evaluation.summary_reason,
            json.dumps(evaluation.rule_checks, ensure_ascii=False),
            json.dumps(evaluation.financial_impact, ensure_ascii=False),
            drafts["draft_en"],
            drafts["draft_ar"],
            now,
            now,
        ),
    )
    con.execute(
        """
        INSERT INTO case_events (case_id, event_type, actor, detail, created_at)
        VALUES (?, 'CASE_CREATED', 'policy_engine', ?, ?)
        """,
        (case_id, f"Evaluated as {evaluation.eligibility} ({evaluation.recommended_action})", now),
    )
    return case_id


def _hydrate_case(row: sqlite3.Row) -> dict[str, Any]:
    d = dict(row)
    d["has_photo_evidence"] = bool(d["has_photo_evidence"])
    d["prefers_exchange"] = bool(d["prefers_exchange"])
    d["rule_checks"] = json.loads(d.pop("rule_checks_json"))
    d["financial_impact"] = json.loads(d.pop("financial_impact_json"))
    if "delivered_at" in d and "created_at" in d:
        age = _recorded_delivery_age(d["rule_checks"])
        d["days_since_delivery"] = age if age is not None else _days_since_delivery(d["delivered_at"], d["created_at"])
    return d


def simulate_return_case(
    request_data: dict[str, Any],
    *,
    db_path: Path | None = None,
    policy: dict[str, Any] | None = None,
) -> dict[str, Any]:
    """Run deterministic policy and financial simulation without persisting to SQLite."""
    order_number = str(request_data.get("order_number", "")).strip()
    if not order_number:
        raise ValueError("order_number is required")

    with db_conn(db_path) as con, con:
        con.execute("BEGIN")
        row = con.execute(_PREVIEW_ORDERS + " WHERE o.order_number = ?", (order_number,)).fetchone()
        if row is None:
            raise KeyError(f"Synthetic order '{order_number}' not found")
        order, fixture_age = _preview_order(row)
        active_policy = policy or _active_policy(con)

    delivery_age = None if request_data.get("requested_at") else fixture_age
    evaluation = evaluate_return_request(order, request_data, active_policy, days_since_delivery=delivery_age)
    drafts = generate_response_drafts(order, request_data, evaluation, active_policy)
    return {
        "order": order,
        "days_since_delivery": _recorded_delivery_age(evaluation.rule_checks),
        "eligibility": evaluation.eligibility,
        "recommended_action": evaluation.recommended_action,
        "priority": evaluation.priority,
        "summary_reason": evaluation.summary_reason,
        "rule_checks": evaluation.rule_checks,
        "financial_impact": evaluation.financial_impact,
        "draft_en": drafts["draft_en"],
        "draft_ar": drafts["draft_ar"],
        "preferred_language": drafts["preferred_language"],
    }


def _aggregate_metrics(cases: list[dict[str, Any]]) -> dict[str, Any]:
    total = len(cases)
    pending = sum(1 for c in cases if c.get("status") == "PENDING_HUMAN_REVIEW")
    eligible_or_exchange = sum(1 for c in cases if c["eligibility"] in {"ELIGIBLE", "EXCHANGE_RECOMMENDED"})
    exchange_opps = sum(
        1 for c in cases
        if c["eligibility"] == "EXCHANGE_RECOMMENDED" or c.get("status") == "EXCHANGE_APPROVED"
    )
    by_status: dict[str, int] = {}
    by_eligibility: dict[str, int] = {}
    by_reason: dict[str, int] = {}
    by_channel: dict[str, int] = {}
    financial_cents: dict[str, dict[str, int]] = {}
    exchange_credit_cents = 0

    for c in cases:
        status = c.get("status", "PENDING_HUMAN_REVIEW")
        by_status[status] = by_status.get(status, 0) + 1
        eligibility = c["eligibility"]
        by_eligibility[eligibility] = by_eligibility.get(eligibility, 0) + 1
        by_reason[c["reason"]] = by_reason.get(c["reason"], 0) + 1
        channel = c.get("channel") or "Direct"
        by_channel[channel] = by_channel.get(channel, 0) + 1
        amounts = financial_cents.setdefault(eligibility, {"refund_exposure": 0, "exchange_retention": 0})
        impact = c["financial_impact"]
        if eligibility != "INELIGIBLE":
            amounts["refund_exposure"] += round(impact["refund_exposure"] * 100)
        if eligibility in {"EXCHANGE_RECOMMENDED", "CONDITIONAL_REVIEW"}:
            amounts["exchange_retention"] += round(impact["net_retained_if_exchanged"] * 100)
            exchange_credit_cents += round(impact["exchange_credit"] * 100)

    return {
        "total_cases": total,
        "pending_human_review": pending,
        "reviewed_cases": total - pending,
        "high_priority_cases": sum(1 for c in cases if c.get("priority") == "HIGH"),
        "auto_validated_rate": round((eligible_or_exchange / total) * 100, 1) if total else 0.0,
        "exchange_opportunities": exchange_opps,
        "refund_exposure_total": sum(row["refund_exposure"] for row in financial_cents.values()) / 100,
        "exchange_retention_potential": sum(row["exchange_retention"] for row in financial_cents.values()) / 100,
        "exchange_credit_total": exchange_credit_cents / 100,
        "by_status": by_status,
        "by_eligibility": by_eligibility,
        "by_reason": by_reason,
        "by_channel": by_channel,
        "financial_by_eligibility": {
            eligibility: {name: cents / 100 for name, cents in amounts.items()}
            for eligibility, amounts in financial_cents.items()
        },
    }


def simulate_policy_impact(
    policy_data: dict[str, Any],
    *,
    db_path: Path | None = None,
) -> dict[str, Any]:
    """Evaluate all current synthetic cases under a candidate policy without persisting changes."""
    candidate_policy = _normalize_policy(policy_data)
    cases = list_cases(db_path=db_path)
    baseline = _aggregate_metrics(cases)

    simulated_cases: list[dict[str, Any]] = []
    case_shifts: list[dict[str, Any]] = []
    for c in cases:
        order = {
            "order_number": c["order_number"],
            "customer_name": c["customer_name"],
            "item_name": c["item_name"],
            "item_category": c["item_category"],
            "order_amount": c["order_amount"],
            "delivered_at": c["delivered_at"],
        }
        req = {
            "reason": c["reason"],
            "item_condition": c["item_condition"],
            "has_photo_evidence": c["has_photo_evidence"],
            "prefers_exchange": c["prefers_exchange"],
        }
        ev = evaluate_return_request(order, req, candidate_policy, days_since_delivery=c["days_since_delivery"])
        simulated_cases.append({
            **c,
            "eligibility": ev.eligibility,
            "recommended_action": ev.recommended_action,
            "priority": ev.priority,
            "financial_impact": ev.financial_impact,
        })
        if (
            ev.eligibility != c["eligibility"]
            or ev.recommended_action != c["recommended_action"]
            or ev.priority != c["priority"]
        ):
            case_shifts.append({
                "case_id": c["case_id"],
                "order_number": c["order_number"],
                "customer_name": c["customer_name"],
                "item_name": c["item_name"],
                "before_eligibility": c["eligibility"],
                "after_eligibility": ev.eligibility,
                "before_action": c["recommended_action"],
                "after_action": ev.recommended_action,
                "before_priority": c["priority"],
                "after_priority": ev.priority,
            })

    simulated = _aggregate_metrics(simulated_cases)
    return {
        "policy": candidate_policy,
        "baseline": baseline,
        "simulated": simulated,
        "deltas": {
            "retention_delta": round(simulated["exchange_retention_potential"] - baseline["exchange_retention_potential"], 2),
            "refund_delta": round(simulated["refund_exposure_total"] - baseline["refund_exposure_total"], 2),
            "exchange_credit_delta": round(simulated["exchange_credit_total"] - baseline["exchange_credit_total"], 2),
            "auto_validated_delta": round(simulated["auto_validated_rate"] - baseline["auto_validated_rate"], 1),
            "changed_cases_count": len(case_shifts),
        },
        "case_shifts": case_shifts,
    }


def list_cases(
    *,
    status: str | None = None,
    eligibility: str | None = None,
    q: str | None = None,
    db_path: Path | None = None,
) -> list[dict[str, Any]]:
    with db_conn(db_path) as con:
        return _list_cases(con, status=status, eligibility=eligibility, q=q)


def _list_cases(
    con: sqlite3.Connection,
    *,
    status: str | None = None,
    eligibility: str | None = None,
    q: str | None = None,
) -> list[dict[str, Any]]:
    clauses: list[str] = []
    params: list[Any] = []
    if status:
        clauses.append("c.status = ?")
        params.append(status)
    if eligibility:
        clauses.append("c.eligibility = ?")
        params.append(eligibility)
    if q:
        clauses.append("(c.case_id LIKE ? OR c.order_number LIKE ? OR o.customer_name LIKE ? OR o.item_name LIKE ?)")
        like = f"%{q}%"
        params.extend([like, like, like, like])

    where = ("WHERE " + " AND ".join(clauses)) if clauses else ""
    sql = f"""
        SELECT c.*, o.customer_name, o.customer_email, o.customer_phone,
               o.item_name, o.item_category, o.order_amount, o.delivered_at, o.channel
        FROM return_cases c
        JOIN synthetic_orders o ON o.order_number = c.order_number
        {where}
        ORDER BY c.created_at DESC, c.case_id DESC
    """
    rows = con.execute(sql, params).fetchall()
    return [_hydrate_case(r) for r in rows]


def get_case(case_id: str, *, db_path: Path | None = None) -> dict[str, Any] | None:
    with db_conn(db_path) as con, con:
        con.execute("BEGIN")
        return _get_case(con, case_id)


def _get_case(con: sqlite3.Connection, case_id: str) -> dict[str, Any] | None:
    row = con.execute(
        """
        SELECT c.*, o.customer_name, o.customer_email, o.customer_phone,
               o.item_name, o.item_category, o.order_amount, o.delivered_at, o.channel
        FROM return_cases c
        JOIN synthetic_orders o ON o.order_number = c.order_number
        WHERE c.case_id = ?
        """,
        (case_id,),
    ).fetchone()
    if row is None:
        return None
    case = _hydrate_case(row)
    events = con.execute(
        "SELECT event_type, actor, detail, created_at FROM case_events WHERE case_id = ? ORDER BY id ASC",
        (case_id,),
    ).fetchall()
    case["events"] = [dict(e) for e in events]
    case["review_version"] = len(events)
    return case


DECISION_TO_STATUS = {
    "APPROVE_FOR_SEND": "APPROVED_FOR_SEND",
    "CONVERT_TO_EXCHANGE": "EXCHANGE_APPROVED",
    "REQUEST_INFO": "AWAITING_CUSTOMER_INFO",
    "DECLINE": "DECLINED_REVIEWED",
    "ESCALATE": "ESCALATED",
    "CLOSE": "CLOSED",
}


class ReviewConflict(ValueError):
    """The operator no longer has a current editable review."""


def review_case(
    case_id: str,
    decision: str,
    *,
    response_text: str | None = None,
    reviewer_note: str = "",
    reviewer: str = "operator",
    expected_version: int | None = None,
    db_path: Path | None = None,
) -> dict[str, Any]:
    """Record human review decision and optional edited response draft."""
    if decision not in DECISION_TO_STATUS:
        raise ValueError(f"Unsupported review decision '{decision}'")
    new_status = DECISION_TO_STATUS[decision]
    now = _now_iso()

    with db_conn(db_path) as con, con:
        con.execute("BEGIN IMMEDIATE")
        existing = con.execute("SELECT status FROM return_cases WHERE case_id = ?", (case_id,)).fetchone()
        if existing is None:
            raise KeyError(f"Return case '{case_id}' not found")

        if existing["status"] == "CLOSED":
            raise ReviewConflict("This case is closed")
        if expected_version is not None:
            current = con.execute(
                "SELECT COUNT(*) FROM case_events WHERE case_id = ?", (case_id,)
            ).fetchone()[0]
            if expected_version != current:
                raise ReviewConflict("This case changed. Reload before reviewing.")
        if decision == "CLOSE":
            response_text = None
        elif response_text is None:
            response_text = ""
        if response_text is not None:
            con.execute(
                """
                UPDATE return_cases
                SET status = ?, approved_response = ?, reviewer_note = ?, updated_at = ?
                WHERE case_id = ?
                """,
                (new_status, response_text.strip(), reviewer_note.strip(), now, case_id),
            )
        else:
            con.execute(
                """
                UPDATE return_cases
                SET status = ?, reviewer_note = ?, updated_at = ?
                WHERE case_id = ?
                """,
                (new_status, reviewer_note.strip(), now, case_id),
            )
        con.execute(
            """
            INSERT INTO case_events (case_id, event_type, actor, detail, created_at)
            VALUES (?, 'HUMAN_REVIEW', ?, ?, ?)
            """,
            (case_id, reviewer, f"Decision: {decision} -> {new_status}. {reviewer_note.strip()}".strip(), now),
        )
        return _get_case(con, case_id)  # type: ignore[return-value]


def dashboard_state() -> dict[str, Any]:
    with db_conn() as con, con:
        con.execute("BEGIN")
        return {"summary": _dashboard_summary(con), "policy": _active_policy(con)}


def _dashboard_summary(con: sqlite3.Connection) -> dict[str, Any]:
    return {
        **_aggregate_metrics(_list_cases(con)),
        "synthetic_notice": "100% synthetic demo dataset — no live customer PII or external messaging.",
    }
