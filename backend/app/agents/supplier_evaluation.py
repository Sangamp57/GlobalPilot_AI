"""Supplier Evaluation Agent — transparent weighted supplier scoring."""

from __future__ import annotations

from typing import Any

from sqlalchemy import or_, select
from sqlalchemy.orm import Session

from app.agents.base import AgentInputError, AgentResult, require_product
from app.models import Supplier
from app.services.supplier import evaluate_suppliers


def visible_suppliers(db: Session, product_id: int, user_id: int | None, include_demo: bool, supplier_ids: list[int] | None = None) -> list[Supplier]:
    stmt = select(Supplier).where(Supplier.product_id == product_id)
    if user_id is None:
        if not include_demo:
            return []
        stmt = stmt.where(Supplier.verification_status == "demo_sample")
    else:
        conditions = [Supplier.created_by == user_id]
        if include_demo:
            conditions.append(Supplier.verification_status == "demo_sample")
        stmt = stmt.where(or_(*conditions))
    if supplier_ids:
        stmt = stmt.where(Supplier.id.in_(supplier_ids))
    return list(db.scalars(stmt.order_by(Supplier.price_per_unit)).all())


def run(
    db: Session,
    *,
    product: int | None = None,
    product_id: int | None = None,
    weights: dict[str, float] | None = None,
    include_demo: bool = True,
    supplier_ids: list[int] | None = None,
    user_id: int | None = None,
    **_ignored: Any,
) -> AgentResult:
    if product is None:
        if product_id is None:
            raise AgentInputError(422, "product_id is required.")
        product = require_product(db, product_id)
    records = visible_suppliers(db, product.id, user_id, include_demo, supplier_ids)
    result = evaluate_suppliers(db, product, records, weights)
    top = result["results"][0] if result["results"] else None
    summary = (
        f"Evaluated {len(result['results'])} suppliers for HS {product.hs_code}"
        + (f"; top supplier: {top['name']} ({top['total_score']}/100, grade {top['grade']}; flags: {', '.join(top['flags']) or 'none'})." if top else "; no supplier records available.")
    )
    return AgentResult(output=result, sources=result.get("sources", []), summary=summary)
