"""Deterministic scoring: market opportunity, product discovery, dashboard aggregates and trade views."""

from __future__ import annotations

import math
from collections import defaultdict
from typing import Any

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.models import (
    AgentExecution,
    AiReport,
    Country,
    CountryIndicator,
    DataSource,
    Product,
    TradeStatistic,
)
from app.services.cache import cache, hash_key
from app.services.serializers import execution_out, now_iso, utc_iso

DEFAULT_MARKET_WEIGHTS: dict[str, float] = {
    "market_size": 0.25,
    "growth": 0.25,
    "momentum": 0.15,
    "economic_strength": 0.15,
    "openness": 0.10,
    "stability": 0.10,
}
DEFAULT_PRODUCT_WEIGHTS: dict[str, float] = {"size": 0.30, "growth": 0.30, "momentum": 0.20, "market": 0.20}
DEFAULT_SUPPLIER_WEIGHTS: dict[str, float] = {"price": 0.30, "delivery": 0.20, "reliability": 0.30, "quality": 0.20}
MARKET_COMPONENTS = list(DEFAULT_MARKET_WEIGHTS.keys())

COMPONENT_UNITS = {
    "market_size": "USD (latest annual imports)",
    "growth": "% CAGR (window)",
    "momentum": "% avg YoY growth (last up to 3 years)",
    "economic_strength": "USD GDP per capita",
    "openness": "% of GDP (imports of goods & services)",
    "stability": "index 0-100 from |CPI inflation|",
}
COMPONENT_LABELS = {
    "market_size": "market size",
    "growth": "import growth (CAGR)",
    "momentum": "recent momentum",
    "economic_strength": "economic strength",
    "openness": "trade openness",
    "stability": "macro stability",
}
MACRO_CODES = ["NY.GDP.PCAP.CD", "NE.IMP.GNFS.ZS", "FP.CPI.TOTL.ZG", "NY.GDP.MKTP.KD.ZG"]

COMTRADE_SOURCE = {
    "name": "UN Comtrade — International Trade Statistics (public preview API)",
    "url": "https://comtradeapi.un.org/public/v1/preview",
    "license": "UN Comtrade terms of use (free public preview access; attribution required)",
    "detail": "Annual imports by reporter country and HS4 product (partner = World, flow = imports), 2015-2025.",
}
WORLDBANK_SOURCE = {
    "name": "World Bank — World Development Indicators (API v2)",
    "url": "https://api.worldbank.org/v2",
    "license": "CC BY 4.0",
    "detail": "GDP per capita, imports of goods and services (% of GDP), CPI inflation, GDP growth.",
}
OFFICIAL_HS_LOOKUP = [
    {"name": "WCO HS Nomenclature", "url": "https://www.wcotradetools.org/en/harmonized-system"},
    {"name": "WTO Tariffs", "url": "https://tariffdata.wto.org/"},
    {"name": "EU TARIC", "url": "https://ec.europa.eu/taxation_customs/dds2/taric/taric_consultation.jsp?Lang=en"},
    {"name": "US Harmonized Tariff Schedule (USITC)", "url": "https://hts.usitc.gov/"},
    {"name": "China Customs", "url": "http://www.customs.gov.cn/"},
]


class ScoringError(Exception):
    def __init__(self, status_code: int, detail: str):
        super().__init__(detail)
        self.status_code = status_code
        self.detail = detail


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------
def normalize_weights(weights: dict[str, float] | None, defaults: dict[str, float]) -> dict[str, float]:
    merged: dict[str, float] = {}
    for key, default in defaults.items():
        val = default
        if weights and key in weights and weights[key] is not None:
            try:
                val = float(weights[key])
            except (TypeError, ValueError):
                val = default
        merged[key] = max(val, 0.0)
    total = sum(merged.values())
    if total <= 0:
        merged = dict(defaults)
        total = sum(merged.values())
    return {k: round(v / total, 4) for k, v in merged.items()}


def _minmax(values: dict[str, float | None], *, log_scale: bool = False) -> dict[str, float | None]:
    transformed: dict[str, float | None] = {}
    for k, v in values.items():
        if v is None or (isinstance(v, float) and math.isnan(v)):
            transformed[k] = None
        else:
            transformed[k] = math.log10(1.0 + max(float(v), 0.0)) if log_scale else float(v)
    present = [v for v in transformed.values() if v is not None]
    if not present:
        return {k: None for k in values}
    lo, hi = min(present), max(present)
    out: dict[str, float | None] = {}
    for k, v in transformed.items():
        if v is None:
            out[k] = None
        elif hi - lo < 1e-12:
            out[k] = 50.0
        else:
            out[k] = (v - lo) / (hi - lo) * 100.0
    return out


def grade_for(score: float) -> str:
    if score >= 75:
        return "A"
    if score >= 60:
        return "B"
    if score >= 45:
        return "C"
    return "D"


def data_version(db: Session) -> tuple:
    row = db.execute(
        select(func.count(TradeStatistic.id), func.sum(TradeStatistic.trade_value_usd), func.max(TradeStatistic.year)).where(
            TradeStatistic.flow == "M"
        )
    ).one()
    ind = db.execute(select(func.count(CountryIndicator.id), func.max(CountryIndicator.year))).one()
    return (int(row[0] or 0), round(float(row[1] or 0.0), 2), int(row[2] or 0), int(ind[0] or 0), int(ind[1] or 0))


def _latest_indicators(db: Session, country_codes: list[str] | None = None) -> dict[str, dict[str, dict[str, Any]]]:
    stmt = select(CountryIndicator).where(CountryIndicator.indicator_code.in_(MACRO_CODES))
    if country_codes:
        stmt = stmt.where(CountryIndicator.country_code.in_(country_codes))
    latest: dict[str, dict[str, dict[str, Any]]] = defaultdict(dict)
    for row in db.scalars(stmt).all():
        cur = latest[row.country_code].get(row.indicator_code)
        if cur is None or row.year > cur["year"]:
            latest[row.country_code][row.indicator_code] = {
                "year": row.year, "value": float(row.value), "name": row.indicator_name, "source": row.source,
            }
    return latest


# ---------------------------------------------------------------------------
# Market intelligence scoring
# ---------------------------------------------------------------------------
def score_markets(
    db: Session,
    product: Product,
    country_codes: list[str] | None = None,
    weights: dict[str, float] | None = None,
    window_years: int = 5,
) -> dict[str, Any]:
    window_years = max(3, min(int(window_years), 10))
    eff_weights = normalize_weights(weights, DEFAULT_MARKET_WEIGHTS)
    countries = {c.code: c for c in db.scalars(select(Country)).all()}

    rows = db.execute(
        select(TradeStatistic.country_code, TradeStatistic.year, TradeStatistic.trade_value_usd).where(
            TradeStatistic.product_id == product.id, TradeStatistic.flow == "M"
        )
    ).all()
    by_country: dict[str, list[tuple[int, float]]] = defaultdict(list)
    for cc, yr, val in rows:
        if val is not None and val > 0:
            by_country[cc].append((int(yr), float(val)))
    for cc in by_country:
        by_country[cc].sort()

    product_max_year = max((obs[-1][0] for obs in by_country.values() if obs), default=0)
    requested = [c.upper() for c in country_codes] if country_codes else None
    target_codes = requested if requested else sorted(countries.keys())

    excluded: list[dict[str, str]] = []
    candidates: dict[str, list[tuple[int, float]]] = {}
    for code in target_codes:
        if code not in countries:
            excluded.append({"country_code": code, "reason": "Unknown country code (expected ISO3)."})
            continue
        obs = by_country.get(code, [])
        if not obs:
            excluded.append({"country_code": code, "reason": "No import statistics are available for this product."})
            continue
        if len(obs) < 2:
            excluded.append({"country_code": code, "reason": "Insufficient history: fewer than 2 annual observations."})
            continue
        if obs[-1][0] < product_max_year - 1:
            excluded.append(
                {
                    "country_code": code,
                    "reason": f"Latest import observation is {obs[-1][0]}, older than the comparison period ({product_max_year - 1}–{product_max_year}).",
                }
            )
            continue
        candidates[code] = obs

    if not candidates:
        return {
            "product": {"id": product.id, "hs_code": product.hs_code, "name_en": product.name_en, "name_zh": product.name_zh, "category": product.category},
            "weights": eff_weights,
            "window_years": window_years,
            "results": [],
            "excluded": excluded,
            "methodology": _market_methodology(eff_weights, window_years),
            "generated_at": now_iso(),
            "sources": [COMTRADE_SOURCE, WORLDBANK_SOURCE],
        }

    macro = _latest_indicators(db, list(candidates.keys()))
    raw: dict[str, dict[str, Any]] = {}
    for code, obs in candidates.items():
        latest_year, latest_val = obs[-1]
        window = [(y, v) for y, v in obs if y >= latest_year - window_years]
        cagr = None
        if len(window) >= 3 and window[0][1] > 0 and window[-1][0] > window[0][0]:
            span = window[-1][0] - window[0][0]
            cagr = ((window[-1][1] / window[0][1]) ** (1.0 / span) - 1.0) * 100.0
        yoy_changes: list[float] = []
        for i in range(1, len(window)):
            if window[i][0] == window[i - 1][0] + 1 and window[i - 1][1] > 0:
                yoy_changes.append((window[i][1] / window[i - 1][1] - 1.0) * 100.0)
        latest_yoy = yoy_changes[-1] if yoy_changes else None
        momentum = float(sum(yoy_changes[-3:]) / len(yoy_changes[-3:])) if yoy_changes else None
        m = macro.get(code, {})
        gdp_pc = m.get("NY.GDP.PCAP.CD", {}).get("value")
        openness = m.get("NE.IMP.GNFS.ZS", {}).get("value")
        inflation = m.get("FP.CPI.TOTL.ZG", {}).get("value")
        gdp_growth = m.get("NY.GDP.MKTP.KD.ZG", {}).get("value")
        stability = 100.0 * max(0.0, 1.0 - abs(inflation) / 25.0) if inflation is not None else None
        raw[code] = {
            "obs": obs, "window": window, "latest_year": latest_year, "latest": latest_val,
            "cagr": cagr, "latest_yoy": latest_yoy, "momentum": momentum,
            "gdp_pc": gdp_pc, "openness": openness, "inflation": inflation, "gdp_growth": gdp_growth,
            "stability": stability,
        }

    norm_size = _minmax({c: r["latest"] for c, r in raw.items()}, log_scale=True)
    norm_growth = _minmax({c: r["cagr"] for c, r in raw.items()})
    norm_momentum = _minmax({c: r["momentum"] for c, r in raw.items()})
    norm_econ = _minmax({c: r["gdp_pc"] for c, r in raw.items()}, log_scale=True)
    norm_open = _minmax({c: r["openness"] for c, r in raw.items()})
    fallbacks = {"growth": 25.0, "momentum": 25.0, "economic_strength": 50.0, "openness": 50.0, "stability": 50.0}
    n_markets = len(raw)

    results: list[dict[str, Any]] = []
    for code, r in raw.items():
        country = countries[code]
        norm: dict[str, float] = {
            "market_size": float(norm_size[code] if norm_size[code] is not None else 25.0),
            "growth": float(norm_growth[code]) if norm_growth[code] is not None else fallbacks["growth"],
            "momentum": float(norm_momentum[code]) if norm_momentum[code] is not None else fallbacks["momentum"],
            "economic_strength": float(norm_econ[code]) if norm_econ[code] is not None else fallbacks["economic_strength"],
            "openness": float(norm_open[code]) if norm_open[code] is not None else fallbacks["openness"],
            "stability": float(r["stability"]) if r["stability"] is not None else fallbacks["stability"],
        }
        missing = {
            "market_size": False,
            "growth": r["cagr"] is None,
            "momentum": r["momentum"] is None,
            "economic_strength": r["gdp_pc"] is None,
            "openness": r["openness"] is None,
            "stability": r["stability"] is None,
        }
        explanations = {
            "market_size": (
                f"Latest annual imports of US${r['latest'] / 1e9:,.2f}B in {r['latest_year']}; "
                f"log-scaled and min-max normalized across {n_markets} compared markets."
            ),
            "growth": (
                f"Import CAGR of {r['cagr']:+.1f}% per year over {r['window'][0][0]}–{r['window'][-1][0]} "
                f"({len(r['window'])} annual observations in the {window_years}-year window)."
                if r["cagr"] is not None
                else "Fewer than 3 observations inside the growth window; a neutral-low fallback score (25) is used."
            ),
            "momentum": (
                f"Average year-over-year import growth of {r['momentum']:+.1f}% over the last {len([1 for i in range(1, len(r['window'])) if r['window'][i][0] == r['window'][i - 1][0] + 1][-3:])} year(s); latest YoY {_fmt_pct(r['latest_yoy'])}."
                if r["momentum"] is not None
                else "No year-over-year changes available; a neutral-low fallback score (25) is used."
            ),
            "economic_strength": (
                f"GDP per capita of US${r['gdp_pc']:,.0f} (World Bank, latest available year); log-scaled min-max normalization."
                if r["gdp_pc"] is not None
                else "World Bank GDP per capita is unavailable; neutral fallback score (50) is used."
            ),
            "openness": (
                f"Imports of goods and services equal {r['openness']:.1f}% of GDP (World Bank, latest available year)."
                if r["openness"] is not None
                else "World Bank trade-openness indicator is unavailable; neutral fallback score (50) is used."
            ),
            "stability": (
                f"CPI inflation of {r['inflation']:.1f}% (World Bank, latest available year); score = 100 × max(0, 1 − |inflation|/25)."
                if r["inflation"] is not None
                else "World Bank CPI inflation is unavailable; neutral fallback score (50) is used."
            ),
        }
        components: dict[str, dict[str, Any]] = {}
        score = 0.0
        for key in MARKET_COMPONENTS:
            w = eff_weights[key]
            nv = round(norm[key], 1)
            contribution = nv * w
            score += contribution
            raw_value = {
                "market_size": round(r["latest"], 2),
                "growth": round(r["cagr"], 2) if r["cagr"] is not None else None,
                "momentum": round(r["momentum"], 2) if r["momentum"] is not None else None,
                "economic_strength": round(r["gdp_pc"], 2) if r["gdp_pc"] is not None else None,
                "openness": round(r["openness"], 2) if r["openness"] is not None else None,
                "stability": round(r["stability"], 2) if r["stability"] is not None else None,
            }[key]
            components[key] = {
                "raw": raw_value,
                "unit": COMPONENT_UNITS[key],
                "normalized": nv,
                "weight": w,
                "contribution": round(contribution, 2),
                "explanation": explanations[key],
                "missing_data": bool(missing[key]),
            }
        overall = round(min(max(score, 0.0), 100.0), 1)
        ordered = sorted(MARKET_COMPONENTS, key=lambda k: -components[k]["contribution"])
        strongest = ordered[:2]
        weakest = min(MARKET_COMPONENTS, key=lambda k: components[k]["normalized"])
        missing_keys = [COMPONENT_LABELS[k] for k in MARKET_COMPONENTS if components[k]["missing_data"]]
        explanation = (
            f"{country.name_en} scores {overall:.1f}/100 (grade {grade_for(overall)}) for HS {product.hs_code} ({product.name_en}). "
            f"Strongest drivers: {COMPONENT_LABELS[strongest[0]]} ({components[strongest[0]]['normalized']:.0f}/100, +{components[strongest[0]]['contribution']:.1f} pts) "
            f"and {COMPONENT_LABELS[strongest[1]]} ({components[strongest[1]]['normalized']:.0f}/100, +{components[strongest[1]]['contribution']:.1f} pts). "
            f"Weakest factor: {COMPONENT_LABELS[weakest]} ({components[weakest]['normalized']:.0f}/100)."
        )
        if missing_keys:
            explanation += f" Missing data (neutral fallback applied): {', '.join(missing_keys)}."
        results.append(
            {
                "country_code": code,
                "country_name": country.name_en,
                "name_zh": country.name_zh,
                "iso2": country.iso2,
                "region": country.region,
                "latitude": country.latitude,
                "longitude": country.longitude,
                "rank": 0,
                "score": overall,
                "grade": grade_for(overall),
                "latest_year": r["latest_year"],
                "latest_imports_usd": round(r["latest"], 2),
                "import_cagr_pct": round(r["cagr"], 2) if r["cagr"] is not None else None,
                "latest_yoy_pct": round(r["latest_yoy"], 2) if r["latest_yoy"] is not None else None,
                "import_series": [{"year": y, "value": round(v, 2)} for y, v in r["obs"]],
                "components": components,
                "explanation": explanation,
                "sources": [
                    {**COMTRADE_SOURCE, "detail": f"Annual imports HS {product.hs_code}, reporter {code}, partner World, 2015–{r['latest_year']}."},
                    {**WORLDBANK_SOURCE, "detail": "GDP per capita, imports % of GDP, CPI inflation, GDP growth (latest available)."},
                ],
            }
        )

    results.sort(key=lambda x: (-x["score"], -x["latest_imports_usd"], x["country_code"]))
    for i, item in enumerate(results, start=1):
        item["rank"] = i
    return {
        "product": {"id": product.id, "hs_code": product.hs_code, "name_en": product.name_en, "name_zh": product.name_zh, "category": product.category},
        "weights": eff_weights,
        "window_years": window_years,
        "results": results,
        "excluded": excluded,
        "methodology": _market_methodology(eff_weights, window_years),
        "generated_at": now_iso(),
        "sources": [COMTRADE_SOURCE, WORLDBANK_SOURCE],
    }


def _fmt_pct(v: float | None) -> str:
    return f"{v:+.1f}%" if v is not None else "n/a"


def _market_methodology(weights: dict[str, float], window_years: int) -> str:
    w = ", ".join(f"{k} {v:.2f}" for k, v in weights.items())
    return (
        "Opportunity score = weighted sum of six components normalized 0–100 within the compared market set: "
        "market_size (log10 latest annual imports, min-max), growth (import CAGR over a "
        f"{window_years}-year window, min-max), momentum (mean of the last up to 3 YoY growth rates, min-max), "
        "economic_strength (log10 GDP per capita, min-max), openness (imports of goods & services % of GDP, min-max), "
        "stability (100 × max(0, 1 − |CPI inflation| / 25)). "
        f"Effective weights: {w}. Missing macro data uses neutral 50; missing growth/momentum uses 25. "
        "All-equal values normalize to 50. Grades: A ≥ 75, B ≥ 60, C ≥ 45, else D. "
        "Countries whose latest import observation is older than the comparison period or who have fewer than 2 observations are excluded. "
        "Scores are relative to the compared set and reflect trade-based demand, not consumer sales."
    )


def scored_markets_cached(db: Session, product: Product, version: tuple) -> dict[str, Any]:
    key = hash_key("market_score_default", product.id, version)
    cached = cache.get(key)
    if cached is not None:
        return cached
    res = score_markets(db, product)
    cache.set(key, res, ttl_seconds=900)
    return res


# ---------------------------------------------------------------------------
# Product discovery
# ---------------------------------------------------------------------------
def product_opportunities(
    db: Session,
    category: str | None = None,
    limit: int = 10,
    weights: dict[str, float] | None = None,
) -> dict[str, Any]:
    eff = normalize_weights(weights, DEFAULT_PRODUCT_WEIGHTS)
    version = data_version(db)
    key = hash_key("product_opportunities_all", version)
    base = cache.get(key)
    if base is None:
        products = db.scalars(select(Product).order_by(Product.hs_code)).all()
        totals_raw = db.execute(
            select(TradeStatistic.product_id, TradeStatistic.year, func.sum(TradeStatistic.trade_value_usd))
            .where(TradeStatistic.flow == "M")
            .group_by(TradeStatistic.product_id, TradeStatistic.year)
        ).all()
        totals_by_product: dict[int, dict[int, float]] = defaultdict(dict)
        for pid, yr, total in totals_raw:
            totals_by_product[pid][int(yr)] = float(total or 0.0)

        base_rows: list[dict[str, Any]] = []
        for p in products:
            yearly = totals_by_product.get(p.id, {})
            years = sorted(y for y, v in yearly.items() if v > 0)
            if not years:
                base_rows.append(
                    {
                        "product_id": p.id, "hs_code": p.hs_code, "name_en": p.name_en, "name_zh": p.name_zh, "category": p.category,
                        "total_imports_usd": 0.0, "latest_year": None, "cagr_pct": None, "yoy_growth_pct": None,
                        "avg_market_score": None, "best_market": None, "_size_raw": None, "_growth_raw": None, "_momentum_raw": None, "_market_raw": None,
                    }
                )
                continue
            latest_year = years[-1]
            latest_total = yearly[latest_year]
            prev = yearly.get(latest_year - 1)
            yoy = ((latest_total - prev) / prev * 100.0) if prev and prev > 0 else None
            first_year = years[0]
            cagr = None
            if len(years) >= 3 and first_year > 0 and yearly[first_year] > 0 and latest_year > first_year:
                cagr = ((latest_total / yearly[first_year]) ** (1.0 / (latest_year - first_year)) - 1.0) * 100.0
            ms = scored_markets_cached(db, p, version)
            res = ms["results"]
            avg_score = round(sum(r["score"] for r in res) / len(res), 2) if res else None
            best = None
            if res:
                top = res[0]
                best = {"code": top["country_code"], "name_en": top["country_name"], "name_zh": top["name_zh"], "score": top["score"]}
            base_rows.append(
                {
                    "product_id": p.id, "hs_code": p.hs_code, "name_en": p.name_en, "name_zh": p.name_zh, "category": p.category,
                    "total_imports_usd": round(latest_total, 2), "latest_year": latest_year,
                    "cagr_pct": round(cagr, 2) if cagr is not None else None,
                    "yoy_growth_pct": round(yoy, 2) if yoy is not None else None,
                    "avg_market_score": avg_score, "best_market": best,
                    "_size_raw": latest_total, "_growth_raw": cagr, "_momentum_raw": yoy, "_market_raw": avg_score,
                }
            )
        base = {"rows": base_rows, "version": version}
        cache.set(key, base, ttl_seconds=900)

    rows = base["rows"]
    n_size = _minmax({str(r["product_id"]): r["_size_raw"] for r in rows}, log_scale=True)
    n_growth = _minmax({str(r["product_id"]): r["_growth_raw"] for r in rows})
    n_momentum = _minmax({str(r["product_id"]): r["_momentum_raw"] for r in rows})
    fallback_scores = {"size": 25.0, "growth": 25.0, "momentum": 25.0, "market": 50.0}

    out: list[dict[str, Any]] = []
    for r in rows:
        if category and r["category"].lower() != category.lower():
            continue
        pid = str(r["product_id"])
        breakdown = {
            "size": round(float(n_size[pid]), 1) if n_size[pid] is not None else fallback_scores["size"],
            "growth": round(float(n_growth[pid]), 1) if n_growth[pid] is not None else fallback_scores["growth"],
            "momentum": round(float(n_momentum[pid]), 1) if n_momentum[pid] is not None else fallback_scores["momentum"],
            "market": round(float(r["_market_raw"]), 1) if r["_market_raw"] is not None else fallback_scores["market"],
        }
        score = round(sum(breakdown[k] * eff[k] for k in eff), 1)
        out.append(
            {
                "product_id": r["product_id"], "hs_code": r["hs_code"], "name_en": r["name_en"], "name_zh": r["name_zh"], "category": r["category"],
                "total_imports_usd": r["total_imports_usd"], "latest_year": r["latest_year"],
                "cagr_pct": r["cagr_pct"], "yoy_growth_pct": r["yoy_growth_pct"],
                "avg_market_score": r["avg_market_score"], "best_market": r["best_market"],
                "opportunity_score": score, "breakdown": breakdown, "rank": 0,
            }
        )
    out.sort(key=lambda x: (-x["opportunity_score"], -x["total_imports_usd"]))
    for i, item in enumerate(out, start=1):
        item["rank"] = i
    limited = out[: max(1, min(int(limit), 50))]
    return {
        "weights": eff,
        "results": limited,
        "total": len(out),
        "methodology": (
            "Product opportunity score = weighted sum of four components: size (log10 total latest-year imports across tracked markets, min-max across the catalog), "
            "growth (CAGR of total imports, min-max), momentum (latest YoY growth of total imports, min-max) and market "
            "(average default-weight market opportunity score 0–100). "
            f"Effective weights: {', '.join(f'{k} {v:.2f}' for k, v in eff.items())}. Missing values fall back to 25 (size/growth/momentum) or 50 (market). "
            "Normalization is computed across the full catalog before any category filter. Scores are relative and not a profit guarantee."
        ),
        "sources": [COMTRADE_SOURCE, WORLDBANK_SOURCE],
        "generated_at": now_iso(),
    }


# ---------------------------------------------------------------------------
# Dashboard
# ---------------------------------------------------------------------------
def dashboard_overview(db: Session) -> dict[str, Any]:
    version = data_version(db)
    key = hash_key("dashboard_overview", version, db.execute(select(func.max(DataSource.updated_at))).scalar(), db.execute(select(func.count(AiReport.id))).scalar())
    cached = cache.get(key)
    if cached is not None:
        return cached

    products = db.scalars(select(Product).order_by(Product.hs_code)).all()
    countries = db.scalars(select(Country).order_by(Country.name_en)).all()
    trade_count, year_min, year_max = db.execute(
        select(func.count(TradeStatistic.id), func.min(TradeStatistic.year), func.max(TradeStatistic.year)).where(TradeStatistic.flow == "M")
    ).one()

    trends_rows = db.execute(
        select(TradeStatistic.year, func.sum(TradeStatistic.trade_value_usd)).where(TradeStatistic.flow == "M").group_by(TradeStatistic.year).order_by(TradeStatistic.year)
    ).all()
    demand_trends = [{"year": int(y), "total_imports_usd": round(float(v or 0.0), 2)} for y, v in trends_rows]

    # per-country per-year totals
    ctry_rows = db.execute(
        select(TradeStatistic.country_code, TradeStatistic.year, func.sum(TradeStatistic.trade_value_usd))
        .where(TradeStatistic.flow == "M")
        .group_by(TradeStatistic.country_code, TradeStatistic.year)
    ).all()
    by_country: dict[str, dict[int, float]] = defaultdict(dict)
    for cc, yr, total in ctry_rows:
        by_country[cc][int(yr)] = float(total or 0.0)

    avg_scores: dict[str, list[float]] = defaultdict(list)
    for p in products:
        ms = scored_markets_cached(db, p, version)
        for r in ms["results"]:
            avg_scores[r["country_code"]].append(r["score"])

    macro_growth = _latest_indicators(db, None)
    market_map = []
    for c in countries:
        yearly = by_country.get(c.code, {})
        years = sorted(yearly.keys())
        latest_year = years[-1] if years else None
        latest_total = yearly.get(latest_year) if latest_year else None
        prev = yearly.get(latest_year - 1) if latest_year else None
        yoy = ((latest_total - prev) / prev * 100.0) if latest_total and prev and prev > 0 else None
        scores = avg_scores.get(c.code, [])
        market_map.append(
            {
                "code": c.code, "iso2": c.iso2, "name_en": c.name_en, "name_zh": c.name_zh, "region": c.region,
                "latitude": c.latitude, "longitude": c.longitude,
                "latest_imports_usd": round(latest_total, 2) if latest_total is not None else None,
                "latest_year": latest_year,
                "yoy_growth_pct": round(yoy, 2) if yoy is not None else None,
                "opportunity_score": round(sum(scores) / len(scores), 1) if scores else None,
                "macro_growth_pct": round(macro_growth.get(c.code, {}).get("NY.GDP.MKTP.KD.ZG", {}).get("value"), 2)
                if macro_growth.get(c.code, {}).get("NY.GDP.MKTP.KD.ZG") else None,
            }
        )

    opps = product_opportunities(db, limit=6)
    top_products = [
        {
            "product_id": r["product_id"], "hs_code": r["hs_code"], "name_en": r["name_en"], "name_zh": r["name_zh"], "category": r["category"],
            "total_imports_usd": r["total_imports_usd"], "latest_year": r["latest_year"], "cagr_pct": r["cagr_pct"],
            "yoy_growth_pct": r["yoy_growth_pct"], "opportunity_score": r["opportunity_score"],
            "avg_market_score": r["avg_market_score"],
            "top_market_code": r["best_market"]["code"] if r["best_market"] else None,
            "top_market_name": r["best_market"]["name_en"] if r["best_market"] else None,
        }
        for r in opps["results"]
    ]

    recent = db.scalars(select(AgentExecution).order_by(AgentExecution.created_at.desc(), AgentExecution.id.desc()).limit(8)).all()
    sources_updated = db.execute(select(func.max(DataSource.updated_at))).scalar()

    out = {
        "kpis": {
            "markets": len(countries),
            "products": len(products),
            "trade_observations": int(trade_count or 0),
            "year_min": int(year_min) if year_min else None,
            "year_max": int(year_max) if year_max else None,
            "reports_generated": int(db.execute(select(func.count(AiReport.id))).scalar() or 0),
            "agents_available": 8,
        },
        "market_map": market_map,
        "demand_trends": demand_trends,
        "top_products": top_products,
        "recent_agent_runs": [execution_out(e) for e in recent],
        "data_sources_updated_at": utc_iso(sources_updated),
    }
    cache.set(key, out, ttl_seconds=300)
    return out


# ---------------------------------------------------------------------------
# Country profile & trade views
# ---------------------------------------------------------------------------
def _indicators_latest_for_country(db: Session, code: str) -> list[dict[str, Any]]:
    rows = db.scalars(select(CountryIndicator).where(CountryIndicator.country_code == code)).all()
    latest: dict[str, CountryIndicator] = {}
    for r in rows:
        cur = latest.get(r.indicator_code)
        if cur is None or r.year > cur.year:
            latest[r.indicator_code] = r
    ordered = sorted(latest.values(), key=lambda r: (-(r.value if r.value is not None else 0), r.indicator_code))
    return [
        {"indicator_code": r.indicator_code, "indicator_name": r.indicator_name, "year": r.year, "value": float(r.value), "source": r.source}
        for r in ordered
    ]


def country_profile(db: Session, country: Country, product: Product | None = None) -> dict[str, Any]:
    from app.services.serializers import country_base

    indicators = _indicators_latest_for_country(db, country.code)
    latest_macro: dict[str, Any] = {}
    for ind in indicators:
        if ind["indicator_code"] not in latest_macro:
            latest_macro[ind["indicator_code"]] = ind
    country_payload = country_base(country)
    country_payload.update(
        {
            "latest_gdp_usd": latest_macro.get("NY.GDP.MKTP.CD", {}).get("value"),
            "latest_gdp_per_capita_usd": latest_macro.get("NY.GDP.PCAP.CD", {}).get("value"),
            "latest_population": latest_macro.get("SP.POP.TOTL", {}).get("value"),
            "latest_inflation_pct": latest_macro.get("FP.CPI.TOTL.ZG", {}).get("value"),
            "latest_internet_pct": latest_macro.get("IT.NET.USER.ZS", {}).get("value"),
            "latest_year": max((i["year"] for i in indicators), default=None),
        }
    )

    import_series: list[dict[str, Any]] = []
    if product is not None:
        rows = db.execute(
            select(TradeStatistic.year, TradeStatistic.trade_value_usd)
            .where(TradeStatistic.product_id == product.id, TradeStatistic.country_code == country.code, TradeStatistic.flow == "M")
            .order_by(TradeStatistic.year)
        ).all()
        import_series = [{"year": int(y), "value": round(float(v), 2)} for y, v in rows]

    latest_rows = db.execute(
        select(TradeStatistic.product_id, TradeStatistic.year, TradeStatistic.trade_value_usd)
        .where(TradeStatistic.country_code == country.code, TradeStatistic.flow == "M")
        .order_by(TradeStatistic.year)
    ).all()
    latest_by_product: dict[int, tuple[int, float]] = {}
    for pid, yr, val in latest_rows:
        latest_by_product[pid] = (int(yr), float(val))
    product_map = {p.id: p for p in db.scalars(select(Product)).all()}
    top_products = []
    for pid, (yr, val) in sorted(latest_by_product.items(), key=lambda kv: -kv[1][1])[:6]:
        p = product_map.get(pid)
        if not p:
            continue
        top_products.append(
            {
                "product_id": p.id, "hs_code": p.hs_code, "name_en": p.name_en, "name_zh": p.name_zh,
                "latest_imports_usd": round(val, 2), "latest_year": yr,
            }
        )

    return {
        "country": country_payload,
        "indicators": indicators,
        "product": {"id": product.id, "hs_code": product.hs_code, "name_en": product.name_en, "name_zh": product.name_zh} if product else None,
        "import_series": import_series,
        "top_products": top_products,
        "sources": [WORLDBANK_SOURCE, COMTRADE_SOURCE],
    }


def trade_series(db: Session, product: Product, country: Country) -> dict[str, Any]:
    rows = db.scalars(
        select(TradeStatistic)
        .where(TradeStatistic.product_id == product.id, TradeStatistic.country_code == country.code, TradeStatistic.flow == "M")
        .order_by(TradeStatistic.year)
    ).all()
    retrieved = max((r.retrieved_at for r in rows if r.retrieved_at), default=None)
    return {
        "product_id": product.id,
        "hs_code": product.hs_code,
        "product_name_en": product.name_en,
        "product_name_zh": product.name_zh,
        "country_code": country.code,
        "country_name": country.name_en,
        "unit": "USD",
        "frequency": "annual",
        "series": [
            {
                "year": r.year,
                "value": round(float(r.trade_value_usd), 2),
                "net_weight_kg": r.net_weight_kg,
                "quantity": r.quantity,
            }
            for r in rows
        ],
        "source": {**COMTRADE_SOURCE, **({"retrieved_at": utc_iso(retrieved)} if retrieved else {})},
        "notes": [
            "Values are annual imports reported by the partner country to UN Comtrade (partner = World, flow = imports, HS4 product code).",
            "Import values are a trade-based demand proxy and include re-exports/transit where reported by the source; they are not consumer retail sales.",
            "Net weight / quantity are shown only when reported by the source.",
        ],
    }


def trade_flows(db: Session, product: Product, year: int | None = None) -> dict[str, Any]:
    if year is None:
        year = db.execute(
            select(func.max(TradeStatistic.year)).where(TradeStatistic.product_id == product.id, TradeStatistic.flow == "M")
        ).scalar()
    flows_rows = []
    total = 0.0
    if year is not None:
        rows = db.execute(
            select(TradeStatistic.country_code, TradeStatistic.trade_value_usd)
            .where(TradeStatistic.product_id == product.id, TradeStatistic.year == int(year), TradeStatistic.flow == "M")
        ).all()
        countries = {c.code: c for c in db.scalars(select(Country)).all()}
        total = sum(float(v or 0.0) for _, v in rows)
        for cc, val in rows:
            c = countries.get(cc)
            flows_rows.append(
                {
                    "country_code": cc,
                    "country_name": c.name_en if c else cc,
                    "name_zh": c.name_zh if c else cc,
                    "value": round(float(val), 2),
                    "share_pct": 0.0,
                }
            )
        flows_rows.sort(key=lambda r: -r["value"])
        for r in flows_rows:
            r["share_pct"] = round(r["value"] / total * 100.0, 2) if total > 0 else 0.0
    return {
        "product_id": product.id,
        "hs_code": product.hs_code,
        "year": int(year) if year is not None else None,
        "total_imports_usd": round(total, 2),
        "flows": flows_rows,
    }


def hs_mapping(db: Session, q: str | None = None) -> dict[str, Any]:
    products = db.scalars(select(Product).order_by(Product.hs_code)).all()
    query = (q or "").strip().lower()
    items = []
    for p in products:
        hay = " ".join([p.hs_code, p.name_en, p.name_zh, p.category, p.description_en, " ".join(p.keywords or [])]).lower()
        if query and query not in hay:
            continue
        items.append(
            {
                "product_id": p.id,
                "hs_code": p.hs_code,
                "name_en": p.name_en,
                "name_zh": p.name_zh,
                "category": p.category,
                "chapter": p.hs_code[:2],
                "description_en": p.description_en,
                "description_zh": p.description_zh,
                "official_lookup": OFFICIAL_HS_LOOKUP,
            }
        )
    return {"items": items}
