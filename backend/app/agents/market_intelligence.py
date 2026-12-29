"""Market Intelligence Agent — explainable market opportunity scoring for a product."""

from __future__ import annotations

from typing import Any

from sqlalchemy.orm import Session

from app.agents.base import AgentInputError, AgentResult, require_product
from app.services import scoring
from app.services.serializers import product_out


def run(
    db: Session,
    *,
    product: int | None = None,
    product_id: int | None = None,
    hs_code: str | None = None,
    country_codes: list[str] | None = None,
    weights: dict[str, float] | None = None,
    window_years: int = 5,
    **_ignored: Any,
) -> AgentResult:
    if product is None and product_id is not None:
        product = require_product(db, product_id)
    if product is None and hs_code:
        from sqlalchemy import select

        from app.models import Product

        product = db.scalar(select(Product).where(Product.hs_code == str(hs_code).strip()))
    if product is None:
        raise AgentInputError(422, "product_id or hs_code is required.")
    result = scoring.score_markets(db, product, country_codes=country_codes, weights=weights, window_years=window_years)
    top = result["results"][0] if result["results"] else None
    summary = (
        f"Scored {len(result['results'])} markets for HS {product.hs_code} ({product.name_en})"
        + (f" (excluded {len(result['excluded'])}); top market: {top['country_name']} at {top['score']}/100 (grade {top['grade']})." if top else f"; no market had sufficient data ({len(result['excluded'])} excluded).")
    )
    return AgentResult(output=result, sources=result.get("sources", []), summary=summary)
