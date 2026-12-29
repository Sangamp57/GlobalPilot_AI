"""FX reference endpoints (public)."""

from __future__ import annotations

from fastapi import APIRouter, HTTPException, Query

from app.core.deps import DbSession
from app.services import fx

router = APIRouter(prefix="/fx", tags=["fx"])


@router.get("/currencies")
def currencies(db: DbSession):
    snap = fx.load_fx(db)
    return {"items": sorted(snap.usd_rates.keys()) if snap else ["USD"]}


@router.get("/rates")
def rates(db: DbSession, base: str = Query(default="CNY", min_length=3, max_length=3)):
    try:
        return fx.rates_for_base(db, base)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
