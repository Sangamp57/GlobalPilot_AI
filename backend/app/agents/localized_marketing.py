"""Localized Marketing Agent — six-language copy generator (offline templates + optional LLM)."""

from __future__ import annotations

from typing import Any

from sqlalchemy.orm import Session

from app.agents.base import AgentInputError, AgentResult, require_country, require_product
from app.services import marketing


def run(
    db: Session,
    *,
    product: int | None = None,
    product_id: int | None = None,
    market_country_code: str | None = None,
    language: str = "en",
    channel: str = "marketplace",
    tone: str = "professional",
    features: list[str] | None = None,
    use_llm: Any = "auto",
    **_ignored: Any,
) -> AgentResult:
    if product is None:
        if product_id is None:
            raise AgentInputError(422, "product_id is required.")
        product = require_product(db, product_id)
    if not market_country_code:
        raise AgentInputError(422, "market_country_code is required.")
    market = require_country(db, market_country_code)
    result = marketing.generate_marketing(db, product, market, language=language, channel=channel, tone=tone, features=features or [], use_llm=use_llm)
    summary = (
        f"Generated {result['language_label']} {result['channel']} copy for HS {product.hs_code} in {market.name_en} "
        f"(mode: {result['mode']}; {len(result['listing']['seo_keywords'])} SEO keywords, {len(result['listing']['ad_headlines'])} ad headlines, {len(result['listing']['campaign_ideas'])} campaign ideas)."
    )
    return AgentResult(output=result, sources=result.get("sources", []), summary=summary)
