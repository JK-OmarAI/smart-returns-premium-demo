"""FastAPI local demonstration server for Smart Returns Automation MVP."""
from __future__ import annotations

from contextlib import asynccontextmanager
from typing import Any

from fastapi import FastAPI, HTTPException, Query
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

from app.config import STATIC_DIR
from app.demo_access import hosted_boundary, hosted_mode
from app.policy_engine import INTAKE_CONDITIONS, INTAKE_REASONS
from app.store import (
    DemoResetConflict,
    create_return_case,
    dashboard_state,
    get_active_policy,
    get_case,
    list_cases,
    list_orders,
    refresh_pending_policy_exceptions,
    ReviewConflict,
    review_case,
    seed_demo_data,
    simulate_policy_impact,
    simulate_return_case,
    update_active_policy,
)


class ReturnIntakeRequest(BaseModel):
    order_number: str = Field(..., min_length=2, max_length=64)
    reason: str = Field(..., min_length=2, max_length=64)
    item_condition: str = Field(default="unworn_with_tags", min_length=2, max_length=64)
    has_photo_evidence: bool = False
    prefers_exchange: bool = False
    preferred_language: str = Field(default="en", pattern="^(en|ar)$")
    customer_note: str = Field(default="", max_length=1000)


class HumanReviewRequest(BaseModel):
    expected_version: int | None = Field(default=None, ge=0, strict=True)
    decision: str = Field(..., min_length=2, max_length=40)
    response_text: str | None = Field(default=None, max_length=4000)
    reviewer_note: str = Field(default="", max_length=500)


class PolicyUpdateRequest(BaseModel):
    merchant_name: str = Field(..., min_length=2, max_length=120)
    currency: str = Field(default="EGP", min_length=2, max_length=10)
    return_window_days: int = Field(..., ge=1, le=365)
    exchange_bonus_percent: float = Field(..., ge=0, le=50)
    restocking_fee_percent: float = Field(..., ge=0, le=50)
    high_value_threshold: float = Field(..., ge=0)
    auto_approve_max_amount: float = Field(..., ge=0)
    final_sale_categories: list[str] = Field(default_factory=list)
    require_photo_reasons: list[str] = Field(default_factory=list)
    allowed_conditions: list[str] = Field(default_factory=list)
    human_review_required: bool = True


@asynccontextmanager
async def lifespan(_: FastAPI):
    seed_demo_data()
    refresh_pending_policy_exceptions()
    yield


app = FastAPI(
    title="Smart Returns",
    description="Local synthetic-data demonstration for configurable e-commerce returns & human-reviewed responses.",
    version="2.0.0",
    lifespan=lifespan,
)
app.middleware("http")(hosted_boundary)

if STATIC_DIR.exists():
    app.mount("/static", StaticFiles(directory=str(STATIC_DIR)), name="static")


@app.get("/health")
def health() -> dict[str, Any]:
    return {
        "status": "ok",
        "service": "SmartReturnsAutomationMVP",
        "mode": "hosted_synthetic_demo" if hosted_mode() else "local_synthetic_demo",
        "external_integrations": "disabled",
    }


@app.get("/")
def index():
    return FileResponse(STATIC_DIR / "index.html")


@app.get("/api/dashboard")
def api_dashboard() -> dict[str, Any]:
    return {**dashboard_state(), "hosted": hosted_mode()}


@app.get("/api/orders")
def api_orders() -> dict[str, Any]:
    return {"orders": list_orders()}


@app.get("/api/cases")
def api_list_cases(
    status: str | None = Query(default=None),
    eligibility: str | None = Query(default=None),
    q: str | None = Query(default=None),
) -> dict[str, Any]:
    return {"cases": list_cases(status=status, eligibility=eligibility, q=q)}


@app.get("/api/cases/{case_id}")
def api_get_case(case_id: str) -> dict[str, Any]:
    case = get_case(case_id)
    if case is None:
        raise HTTPException(status_code=404, detail="Case not found")
    return {"case": case}


def _validate_hosted_intake(payload: ReturnIntakeRequest) -> None:
    if hosted_mode() and (
        payload.customer_note
        or payload.reason not in INTAKE_REASONS
        or payload.item_condition not in INTAKE_CONDITIONS
    ):
        raise HTTPException(status_code=400, detail="Use the preset synthetic intake fields.")


@app.post("/api/cases", status_code=201)
def api_create_case(payload: ReturnIntakeRequest) -> dict[str, Any]:
    _validate_hosted_intake(payload)
    try:
        created = create_return_case(payload.model_dump())
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    return {"case": created}


@app.post("/api/simulate")
def api_simulate_case(payload: ReturnIntakeRequest) -> dict[str, Any]:
    _validate_hosted_intake(payload)
    try:
        simulation = simulate_return_case(payload.model_dump())
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    return {"simulation": simulation}


@app.post("/api/simulate-policy")
def api_simulate_policy(payload: PolicyUpdateRequest) -> dict[str, Any]:
    try:
        simulation = simulate_policy_impact(payload.model_dump())
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    return {"simulation": simulation}


@app.post("/api/cases/{case_id}/review")
def api_review_case(case_id: str, payload: HumanReviewRequest) -> dict[str, Any]:
    if hosted_mode() and (payload.response_text is not None or payload.reviewer_note):
        raise HTTPException(status_code=400, detail="Use the preset synthetic review decisions.")
    try:
        updated = review_case(
            case_id,
            payload.decision,
            response_text=payload.response_text,
            reviewer_note=payload.reviewer_note,
            expected_version=payload.expected_version,
        )
    except ReviewConflict as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    return {"case": updated}


@app.get("/api/policy")
def api_get_policy() -> dict[str, Any]:
    return {"policy": get_active_policy()}


@app.put("/api/policy")
def api_update_policy(payload: PolicyUpdateRequest) -> dict[str, Any]:
    try:
        saved = update_active_policy(payload.model_dump())
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    return {"policy": saved}


@app.post("/api/demo/reset")
def api_reset_demo() -> dict[str, Any]:
    try:
        summary = seed_demo_data(force=True)
    except DemoResetConflict as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc
    return {"status": "reset_complete", "summary": summary}
