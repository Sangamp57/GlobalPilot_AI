"""Market intelligence endpoints (public)."""

from __future__ import annotations

from fastapi import APIRouter, HTTPException
from sqlalchemy import select

from app.api.v1.common import get_country_or_404, get_product_or_404
from app.core.deps import DbSession
from app.models import Product
from app.schemas.api import MarketScoreRequest
from app.services import scoring

router = APIRouter(prefix="/markets", tags=["markets"])


@router.post("/score")
def score_markets(payload: MarketScoreRequest, db: DbSession):
    product = None
    if payload.product_id is not None:
        product = get_product_or_404(db, payload.product_id)
    elif payload.hs_code:
        product = db.scalar(select(Product).where(Product.hs_code == payload.hs_code.strip()))
        if product is None:
            raise HTTPException(status_code=404, detail=f"No tracked product with HS code {payload.hs_code}.")
    else:
        raise HTTPException(status_code=422, detail="Provide product_id or hs_code.")
    return scoring.score_markets(
        db, product, country_codes=payload.country_codes, weights=payload.weights, window_years=payload.window_years
    )


@router.get("/{country_code}/profile")
def market_profile(country_code: str, db: DbSession, product_id: int | None = None):
    country = get_country_or_404(db, country_code)
    product = get_product_or_404(db, product_id) if product_id is not None else None
    return scoring.country_profile(db, country, product)
