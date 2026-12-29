"""Trade intelligence endpoints (public)."""

from __future__ import annotations

from fastapi import APIRouter, Query

from app.api.v1.common import get_country_or_404, get_product_or_404
from app.core.deps import DbSession
from app.services import scoring

router = APIRouter(prefix="/trade", tags=["trade"])


@router.get("/series")
def trade_series(db: DbSession, product_id: int = Query(...), country_code: str = Query(..., min_length=3, max_length=3)):
    product = get_product_or_404(db, product_id)
    country = get_country_or_404(db, country_code)
    return scoring.trade_series(db, product, country)


@router.get("/flows")
def trade_flows(db: DbSession, product_id: int = Query(...), year: int | None = None):
    product = get_product_or_404(db, product_id)
    return scoring.trade_flows(db, product, year)


@router.get("/hs-mapping")
def hs_mapping(db: DbSession, q: str | None = None):
    return scoring.hs_mapping(db, q)
