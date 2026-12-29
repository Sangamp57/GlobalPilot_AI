"""Research project endpoints (authenticated, owner-scoped)."""

from __future__ import annotations

from datetime import datetime, timezone

from fastapi import APIRouter, HTTPException, Response, status
from sqlalchemy import select

from app.core.deps import CurrentUser, DbSession
from app.models import Project
from app.schemas.api import ProjectCreate, ProjectUpdate
from app.services.serializers import project_out

router = APIRouter(prefix="/projects", tags=["projects"])


def _validate_refs(db, payload) -> None:
    from app.models import Country, Product

    if getattr(payload, "product_id", None) is not None and db.get(Product, payload.product_id) is None:
        raise HTTPException(status_code=422, detail="product_id does not refer to a known product.")
    if getattr(payload, "market_code", None) and db.get(Country, payload.market_code) is None:
        raise HTTPException(status_code=422, detail="market_code does not refer to a known country.")


@router.get("")
def list_projects(user: CurrentUser, db: DbSession):
    rows = db.scalars(select(Project).where(Project.user_id == user.id).order_by(Project.created_at.desc(), Project.id.desc())).all()
    return [project_out(p) for p in rows]


@router.post("", status_code=status.HTTP_201_CREATED)
def create_project(payload: ProjectCreate, user: CurrentUser, db: DbSession):
    _validate_refs(db, payload)
    project = Project(
        user_id=user.id, name=payload.name.strip(), description=(payload.description or None),
        product_id=payload.product_id, market_code=payload.market_code or None,
    )
    db.add(project)
    db.commit()
    db.refresh(project)
    return project_out(project)


def _get_owned(db, project_id: int, user) -> Project:
    project = db.get(Project, project_id)
    if project is None or (project.user_id != user.id and user.role != "admin"):
        raise HTTPException(status_code=404, detail="Project not found.")
    return project


@router.get("/{project_id}")
def get_project(project_id: int, user: CurrentUser, db: DbSession):
    return project_out(_get_owned(db, project_id, user))


@router.patch("/{project_id}")
def update_project(project_id: int, payload: ProjectUpdate, user: CurrentUser, db: DbSession):
    project = _get_owned(db, project_id, user)
    if project.user_id != user.id:
        raise HTTPException(status_code=403, detail="Only the owner can modify this project.")
    _validate_refs(db, payload)
    data = payload.model_dump(exclude_unset=True)
    if "name" in data and data["name"]:
        project.name = data["name"].strip()
    if "description" in data:
        project.description = data["description"] or None
    if "product_id" in data:
        project.product_id = data["product_id"]
    if "market_code" in data:
        project.market_code = data["market_code"] or None
    project.updated_at = datetime.now(timezone.utc)
    db.add(project)
    db.commit()
    db.refresh(project)
    return project_out(project)


@router.delete("/{project_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_project(project_id: int, user: CurrentUser, db: DbSession):
    project = _get_owned(db, project_id, user)
    if project.user_id != user.id:
        raise HTTPException(status_code=403, detail="Only the owner can delete this project.")
    db.delete(project)
    db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)
