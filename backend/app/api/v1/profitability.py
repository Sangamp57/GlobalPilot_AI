"""Profitability calculator, scenario comparison and saved scenarios."""

from __future__ import annotations

from fastapi import APIRouter, HTTPException, Response, status
from sqlalchemy import select

from app.api.v1.common import raise_http
from app.core.deps import CurrentUser, DbSession, OptionalUser
from app.models import ProfitabilityScenario, Project
from app.schemas.api import CompareRequest, ProfitabilityInput, SaveScenarioRequest
from app.services import profitability
from app.services.serializers import utc_iso

router = APIRouter(prefix="/profitability", tags=["profitability"])


def _save_row(db, user_id: int, name: str, payload: dict, outputs: dict, project_id: int | None, product_id: int | None):
    if project_id is not None:
        project = db.get(Project, project_id)
        if project is None or project.user_id != user_id:
            raise HTTPException(status_code=422, detail="project_id does not refer to one of your projects.")
    row = ProfitabilityScenario(
        user_id=user_id, project_id=project_id, name=name[:160],
        inputs={**payload, "product_id": product_id, "project_id": project_id}, outputs=outputs,
    )
    db.add(row)
    db.commit()
    db.refresh(row)
    return row


def _scenario_out(row: ProfitabilityScenario) -> dict:
    return {
        "id": row.id, "user_id": row.user_id, "project_id": row.project_id, "name": row.name,
        "inputs": row.inputs, "outputs": row.outputs, "created_at": utc_iso(row.created_at),
    }


@router.post("/calculate")
def calculate(payload: ProfitabilityInput, db: DbSession, user: OptionalUser = None):
    data = payload.model_dump()
    try:
        result = profitability.calculate_profitability(db, data)
    except profitability.ProfitabilityError as exc:
        raise_http(exc)
    if payload.save and user is not None:
        row = _save_row(db, user.id, payload.scenario_name or f"Scenario {result['inputs']['currency']} {result['per_unit']['selling_price']:.2f}", data, result, payload.project_id, payload.product_id)
        result["saving_id"] = row.id
    return result


@router.post("/compare")
def compare(payload: CompareRequest, db: DbSession):
    try:
        return profitability.compare_scenarios(db, [s.model_dump() for s in payload.scenarios])
    except profitability.ProfitabilityError as exc:
        raise_http(exc)


@router.get("/scenarios")
def list_scenarios(db: DbSession, user: CurrentUser, project_id: int | None = None):
    stmt = select(ProfitabilityScenario).where(ProfitabilityScenario.user_id == user.id)
    if project_id is not None:
        stmt = stmt.where(ProfitabilityScenario.project_id == project_id)
    rows = db.scalars(stmt.order_by(ProfitabilityScenario.created_at.desc(), ProfitabilityScenario.id.desc())).all()
    return [_scenario_out(r) for r in rows]


@router.post("/scenarios", status_code=status.HTTP_201_CREATED)
def save_scenario(payload: SaveScenarioRequest, db: DbSession, user: CurrentUser):
    data = payload.inputs.model_dump()
    try:
        result = profitability.calculate_profitability(db, data)
    except profitability.ProfitabilityError as exc:
        raise_http(exc)
    row = _save_row(db, user.id, payload.name, data, result, payload.project_id, payload.product_id)
    result["saving_id"] = row.id
    return _scenario_out(row)


@router.delete("/scenarios/{scenario_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_scenario(scenario_id: int, db: DbSession, user: CurrentUser):
    row = db.get(ProfitabilityScenario, scenario_id)
    if row is None or row.user_id != user.id:
        raise HTTPException(status_code=404, detail="Scenario not found.")
    db.delete(row)
    db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)
