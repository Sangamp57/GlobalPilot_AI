"""Agent catalog, execution log, generic agent runner and the central orchestrator report endpoint."""

from __future__ import annotations

import time
from typing import Any

from fastapi import APIRouter, HTTPException, Query
from pydantic import ValidationError
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError

from app.agents import (
    competitor_analysis,
    demand_forecasting,
    localized_marketing,
    market_intelligence,
    orchestrator,
    product_discovery,
    profitability_analysis,
    supplier_evaluation,
    trade_intelligence,
)
from app.agents.base import AGENT_BY_KEY, AGENT_REGISTRY, AgentInputError, log_execution, require_product
from app.api.v1.common import get_product_or_404
from app.core.deps import CurrentUser, DbSession, OptionalUser
from app.models import AgentExecution, AiReport, Project
from app.schemas.api import (
    CompetitorAnalyzeRequest,
    ForecastRequest,
    MarketScoreRequest,
    MarketingRequest,
    ReportRequest,
    SupplierEvaluateRequest,
)
from app.services.serializers import execution_out

router = APIRouter(prefix="/agents", tags=["agents"])


@router.get("")
def list_agents():
    return AGENT_REGISTRY


@router.get("/executions")
def list_executions(db: DbSession, limit: int = Query(default=20, ge=1, le=100), agent_key: str | None = None):
    stmt = select(AgentExecution).order_by(AgentExecution.created_at.desc(), AgentExecution.id.desc()).limit(limit)
    if agent_key:
        stmt = stmt.where(AgentExecution.agent_key == agent_key)
    rows = db.scalars(stmt).all()
    return [execution_out(e) for e in rows]


def _validate_payload(model_cls, data: dict[str, Any]):
    try:
        return model_cls.model_validate(data)
    except ValidationError as exc:
        raise HTTPException(status_code=422, detail=exc.errors()) from exc


@router.post("/run")
def run_agent(payload: dict[str, Any], db: DbSession, user: OptionalUser = None):
    agent_key = str(payload.get("agent_key") or "").strip()
    data = payload.get("input") or {}
    if not isinstance(data, dict):
        raise HTTPException(status_code=422, detail="input must be an object.")
    if agent_key not in AGENT_BY_KEY or agent_key == "orchestrator":
        raise HTTPException(status_code=422, detail=f"Unknown or unsupported agent_key '{agent_key}'.")

    start = time.perf_counter()
    try:
        if agent_key == "product_discovery":
            res = product_discovery.run(db, category=data.get("category"), limit=int(data.get("limit") or 10), weights=data.get("weights"))
        elif agent_key == "market_intelligence":
            req = _validate_payload(MarketScoreRequest, data)
            from sqlalchemy import select as _select

            from app.models import Product

            product = None
            if req.product_id is not None:
                product = require_product(db, req.product_id)
            elif req.hs_code:
                product = db.scalar(_select(Product).where(Product.hs_code == req.hs_code.strip()))
                if product is None:
                    raise AgentInputError(404, f"No tracked product with HS code {req.hs_code}.")
            else:
                raise AgentInputError(422, "product_id or hs_code is required.")
            res = market_intelligence.run(db, product=product, country_codes=req.country_codes, weights=req.weights, window_years=req.window_years)
        elif agent_key == "demand_forecasting":
            req = _validate_payload(ForecastRequest, data)
            res = demand_forecasting.run(db, product_id=req.product_id, country_code=req.country_code, model=req.model, horizon=req.horizon, persist=True)
        elif agent_key == "competitor_analysis":
            if user is None:
                raise AgentInputError(401, "Authentication is required to run the competitor analysis agent on your dataset.")
            req = _validate_payload(CompetitorAnalyzeRequest, data)
            res = competitor_analysis.run(db, product_id=req.product_id, target_price=req.target_price, include_demo=req.include_demo, currency=req.currency, user_id=user.id)
        elif agent_key == "supplier_evaluation":
            if user is None:
                raise AgentInputError(401, "Authentication is required to run the supplier evaluation agent on your dataset.")
            req = _validate_payload(SupplierEvaluateRequest, data)
            res = supplier_evaluation.run(db, product_id=req.product_id, weights=req.weights, include_demo=req.include_demo, supplier_ids=req.supplier_ids, user_id=user.id)
        elif agent_key == "profitability_analysis":
            res = profitability_analysis.run(db, data=data)
        elif agent_key == "localized_marketing":
            req = _validate_payload(MarketingRequest, data)
            res = localized_marketing.run(db, product_id=req.product_id, market_country_code=req.market_country_code, language=req.language, channel=req.channel, tone=req.tone, features=req.features, use_llm=req.use_llm)
        elif agent_key == "trade_intelligence":
            if data.get("product_id") is None:
                raise AgentInputError(422, "product_id is required.")
            res = trade_intelligence.run(db, product_id=int(data["product_id"]), country_code=data.get("country_code"), year=int(data["year"]) if data.get("year") else None)
        else:  # pragma: no cover
            raise AgentInputError(422, "Unsupported agent.")
    except AgentInputError as exc:
        duration = int((time.perf_counter() - start) * 1000)
        log_execution(db, agent_key=agent_key, status="failed", summary=f"Agent failed: {exc.detail}", duration_ms=duration, error=exc.detail, user_id=user.id if user else None)
        raise HTTPException(status_code=exc.status_code, detail=exc.detail) from exc
    except HTTPException:
        raise
    except Exception as exc:  # defensive: never leak internals
        duration = int((time.perf_counter() - start) * 1000)
        log_execution(db, agent_key=agent_key, status="failed", summary="Agent failed with an internal error.", duration_ms=duration, error=repr(exc)[:500], user_id=user.id if user else None)
        raise HTTPException(status_code=500, detail="The agent failed while processing the request.") from exc

    duration = int((time.perf_counter() - start) * 1000)
    log_execution(db, agent_key=agent_key, status="completed", summary=res.summary, duration_ms=duration, sources=res.sources, user_id=user.id if user else None)
    return {"agent_key": agent_key, "status": "completed", "elapsed_ms": duration, "output": res.output, "sources": res.sources}


@router.post("/report")
def generate_report(payload: ReportRequest, db: DbSession, user: OptionalUser = None):
    product = get_product_or_404(db, payload.product_id)
    request = payload.model_dump()
    if user is None:
        request["project_id"] = None
    elif payload.project_id is not None:
        project = db.get(Project, payload.project_id)
        if project is None or project.user_id != user.id:
            raise HTTPException(status_code=422, detail="project_id does not refer to one of your projects.")
    try:
        report = orchestrator.run_report(db, request, product=product, user_id=user.id if user else None)
    except AgentInputError as exc:  # pragma: no cover - orchestrator isolates agent errors
        raise HTTPException(status_code=exc.status_code, detail=exc.detail) from exc

    if user is not None:
        target = report.get("target_market") or {}
        row = AiReport(
            user_id=user.id, project_id=payload.project_id, title=report["title"][:240], product_id=product.id,
            country_code=target.get("code"), status=report["status"], report_json=report,
        )
        try:
            db.add(row)
            db.commit()
            db.refresh(row)
            report["id"] = row.id
            row.report_json = report
            db.add(row)
            db.commit()
        except IntegrityError:
            db.rollback()
            row = AiReport(
                user_id=user.id, project_id=None, title=report["title"][:240], product_id=product.id,
                country_code=target.get("code"), status=report["status"], report_json=report,
            )
            db.add(row)
            db.commit()
            db.refresh(row)
            report["id"] = row.id
    return report
