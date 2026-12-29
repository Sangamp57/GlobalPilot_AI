"""Trade Intelligence Agent — trade flows, HS mapping and data-derived constraints (never invented tariffs)."""

from __future__ import annotations

from typing import Any

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.agents.base import AgentInputError, AgentResult, require_country, require_product
from app.models import CountryIndicator, TradeStatistic
from app.services import scoring


def _latest_indicator(db: Session, code: str, indicator: str) -> tuple[int, float] | None:
    rows = db.scalars(
        select(CountryIndicator).where(CountryIndicator.country_code == code, CountryIndicator.indicator_code == indicator)
    ).all()
    if not rows:
        return None
    latest = max(rows, key=lambda r: r.year)
    return int(latest.year), float(latest.value)


def build_trade_intelligence(db: Session, product, country_code: str | None = None, year: int | None = None) -> dict[str, Any]:
    mapping = scoring.hs_mapping(db, product.hs_code)
    item = next((m for m in mapping["items"] if m["hs_code"] == product.hs_code), None)
    hs_block = {
        "hs_code": product.hs_code,
        "name_en": product.name_en,
        "name_zh": product.name_zh,
        "official_lookup": item["official_lookup"] if item else scoring.OFFICIAL_HS_LOOKUP,
    }
    flows = scoring.trade_flows(db, product, year)
    top_importers = [
        {"country_code": f["country_code"], "country_name": f["country_name"], "value": f["value"], "share_pct": f["share_pct"]}
        for f in flows["flows"][:10]
    ]
    constraints: list[str] = []
    notes: list[str] = [
        "Historical flows are annual imports reported to UN Comtrade (partner = World) — a trade-based demand proxy, not consumer retail sales.",
        "Tariff rates, certification requirements and legal restrictions are NOT included: verify them with the official portals listed in hs_mapping.",
    ]
    if country_code:
        country = require_country(db, country_code)
        obs = db.execute(
            select(TradeStatistic.year, TradeStatistic.trade_value_usd)
            .where(TradeStatistic.product_id == product.id, TradeStatistic.country_code == country.code, TradeStatistic.flow == "M")
            .order_by(TradeStatistic.year)
        ).all()
        series = [(int(y), float(v)) for y, v in obs if v is not None and v > 0]
        if len(series) >= 2:
            (py, pv), (ly, lv) = series[-2], series[-1]
            if ly == py + 1 and pv > 0:
                yoy = (lv / pv - 1.0) * 100.0
                if yoy <= -10:
                    constraints.append(f"Demand risk: {country.name_en} imports of HS {product.hs_code} fell {abs(yoy):.1f}% in {ly} (from {pv / 1e9:,.2f}B to {lv / 1e9:,.2f}B USD) — a contracting market.")
                elif yoy >= 25:
                    constraints.append(f"Volatility watch: {country.name_en} imports of HS {product.hs_code} grew {yoy:.1f}% in {ly}; rapid growth can reverse and may reflect one-off shipments or price effects.")
                else:
                    constraints.append(f"Momentum: {country.name_en} imports of HS {product.hs_code} changed {yoy:+.1f}% in {ly}.")
            if ly < series[-1][0]:
                pass
        elif not series:
            constraints.append(f"No import statistics are available for HS {product.hs_code} in {country.name_en}; market conclusions cannot be drawn from this dataset.")
        elif len(series) == 1:
            constraints.append(f"Only one annual observation ({series[0][0]}) is available for HS {product.hs_code} in {country.name_en}; trend analysis is not possible.")
        infl = _latest_indicator(db, country.code, "FP.CPI.TOTL.ZG")
        if infl and infl[1] > 8:
            constraints.append(f"Macro price risk: CPI inflation in {country.name_en} was {infl[1]:.1f}% in {infl[0]} (World Bank), which can pressure consumer purchasing power and pricing.")
        openness = _latest_indicator(db, country.code, "NE.IMP.GNFS.ZS")
        if openness and openness[1] < 20:
            constraints.append(f"Lower trade openness: imports of goods and services were {openness[1]:.1f}% of GDP in {country.name_en} ({openness[0]}, World Bank), suggesting a relatively closed or domestic-oriented economy.")
        if infl and infl[1] > 25:
            constraints.append(f"High inflation ({infl[1]:.1f}% in {infl[0]}) may indicate currency and pricing instability; the macro stability score applies a zero floor at |inflation| ≥ 25%.")
    else:
        notes.append("No target market was specified, so market-specific constraints are not derived.")
    notes.append("The constraint list is generated deterministically from UN Comtrade and World Bank data only; it is not legal, tax or compliance advice.")
    return {
        "hs_mapping": hs_block,
        "top_importers": top_importers,
        "year": flows["year"],
        "total_imports_usd": flows["total_imports_usd"],
        "constraints": constraints,
        "notes": notes,
    }


def run(db: Session, *, product: int | None = None, product_id: int | None = None, country_code: str | None = None, year: int | None = None, **_ignored: Any) -> AgentResult:
    if product is None:
        if product_id is None:
            raise AgentInputError(422, "product_id is required.")
        product = require_product(db, product_id)
    output = build_trade_intelligence(db, product, country_code=country_code, year=year)
    sources = [
        {**scoring.COMTRADE_SOURCE, "detail": f"Annual imports HS {product.hs_code}, 2015–2025, all tracked reporters."},
        scoring.WORLDBANK_SOURCE,
        {"name": "Official tariff / nomenclature portals", "url": "https://tarifdata.wto.org/", "license": "Official public portals", "detail": "Links only — GlobalPilot AI does not reproduce tariff rates or legal requirements."},
    ]
    summary = (
        f"HS mapping for {product.hs_code} ({product.name_en}); {len(output['top_importers'])} top importers listed"
        + (f" for {output['year']} (total US${output['total_imports_usd'] / 1e9:,.2f}B)" if output["year"] else "")
        + f"; {len(output['constraints'])} data-derived constraint(s) noted."
    )
    return AgentResult(output=output, sources=sources, summary=summary)
