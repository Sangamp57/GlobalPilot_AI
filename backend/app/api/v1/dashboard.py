"""Dashboard overview endpoint (public)."""

from __future__ import annotations

from fastapi import APIRouter

from app.core.deps import DbSession
from app.services import scoring

router = APIRouter(prefix="/dashboard", tags=["dashboard"])


@router.get("/overview")
def overview(db: DbSession):
    return scoring.dashboard_overview(db)
