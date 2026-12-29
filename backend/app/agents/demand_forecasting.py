"""Demand Forecasting Agent — trained time-series models with uncertainty and backtests."""

from __future__ import annotations

from typing import Any

from sqlalchemy.orm import Session

from app.agents.base import AgentInputError, AgentResult, require_country, require_product
from app.services import forecasting


def run(
    db: Session,
    *,
    product: int | None = None,
    product_id: int | None = None,
    country: str | None = None,
    country_code: str | None = None,
    model: str = "best",
    horizon: int = 3,
    persist: bool = False,
    **_ignored: Any,
) -> AgentResult:
    if product is None:
        if product_id is None:
            raise AgentInputError(422, "product_id is required.")
        product = require_product(db, product_id)
    code = country or country_code
    if not code:
        raise AgentInputError(422, "country_code is required.")
    target = require_country(db, code)
    try:
        result = forecasting.forecast_series(db, product, target, model, horizon, persist=persist)
    except forecasting.ForecastError as exc:
        raise AgentInputError(exc.status_code, exc.detail) from exc
    last = result["forecast"][-1]
    summary = (
        f"Forecast HS {product.hs_code} in {target.code} with {result['model_label']} for {horizon} year(s): "
        f"{last['year']} value {last['value'] / 1e9:,.2f}B USD (90% interval {last['lower'] / 1e9:,.2f}B–{last['upper'] / 1e9:,.2f}B); "
        + (f"held-out WAPE {result['metrics']['wape_pct']}%." if result["metrics"].get("wape_pct") is not None else "no held-out backtest available for this series.")
    )
    return AgentResult(output=result, sources=result.get("sources", []), summary=summary)
