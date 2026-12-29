"""Localized marketing studio endpoint (public)."""

from __future__ import annotations

from fastapi import APIRouter

from app.api.v1.common import get_country_or_404, get_product_or_404
from app.core.deps import DbSession
from app.schemas.api import MarketingRequest
from app.services import marketing

router = APIRouter(prefix="/marketing", tags=["marketing"])


@router.post("/generate")
def generate(payload: MarketingRequest, db: DbSession):
    product = get_product_or_404(db, payload.product_id)
    market = get_country_or_404(db, payload.market_country_code)
    return marketing.generate_marketing(
        db, product, market, language=payload.language, channel=payload.channel, tone=payload.tone,
        features=payload.features, use_llm=payload.use_llm,
    )
