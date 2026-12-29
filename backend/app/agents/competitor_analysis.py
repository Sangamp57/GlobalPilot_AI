"""Competitor Analysis Agent — price positioning on user-provided / demo-sample datasets."""

from __future__ import annotations

from typing import Any

from sqlalchemy import or_, select
from sqlalchemy.orm import Session

from app.agents.base import AgentInputError, AgentResult, require_product
from app.models import Competitor
from app.services.competitor import analyze_competitors


def visible_competitors(db: Session, product_id: int, user_id: int | None, include_demo: bool) -> list[Competitor]:
    stmt = select(Competitor).where(Competitor.product_id == product_id)
    if user_id is None:
        if not include_demo:
            return []
        stmt = stmt.where(Competitor.source_type == "demo_sample")
    else:
        conditions = [Competitor.created_by == user_id]
        if include_demo:
            conditions.append(Competitor.source_type == "demo_sample")
        stmt = stmt.where(or_(*conditions))
    return list(db.scalars(stmt.order_by(Competitor.price)).all())


def run(
    db: Session,
    *,
    product: int | None = None,
    product_id: int | None = None,
    target_price: float | None = None,
    include_demo: bool = True,
    currency: str = "USD",
    user_id: int | None = None,
    **_ignored: Any,
) -> AgentResult:
    if product is None:
        if product_id is None:
            raise AgentInputError(422, "product_id is required.")
        product = require_product(db, product_id)
    records = visible_competitors(db, product.id, user_id, include_demo)
    result = analyze_competitors(db, product, records, target_currency=currency, target_price=target_price)
    slots = "no competitor records available" if result["count"] == 0 else (f"analysed {result['count']} records; median price {result['stats']['median_price']} {result['currency']}, range {result['stats']['min_price']}–{result['stats']['max_price']}")
    return AgentResult(output=result, sources=result.get("sources", []), summary=f"Competitor analysis for HS {product.hs_code}: {slots}.")
