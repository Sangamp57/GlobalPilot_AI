"""Product Discovery Agent — ranks tracked products by weighted import opportunity."""

from __future__ import annotations

from typing import Any

from sqlalchemy.orm import Session

from app.agents.base import AgentResult
from app.services import scoring


def run(db: Session, *, category: str | None = None, limit: int = 10, weights: dict[str, float] | None = None, **_ignored: Any) -> AgentResult:
    eff_weights = scoring.normalize_weights(weights, scoring.DEFAULT_PRODUCT_WEIGHTS)
    result = scoring.product_opportunities(db, category=category, limit=limit, weights=eff_weights)
    top = result["results"][0] if result["results"] else None
    summary = (
        f"Ranked {len(result['results'])} products (of {result.get('total', len(result['results']))}) by opportunity score"
        + (f"; top pick: HS {top['hs_code']} {top['name_en']} ({top['opportunity_score']}/100, best market {top['best_market']['name_en'] if top['best_market'] else 'n/a'})." if top else "; no product data available.")
    )
    return AgentResult(output=result, sources=result.get("sources", []), summary=summary)
