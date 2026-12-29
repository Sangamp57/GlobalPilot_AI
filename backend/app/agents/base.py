"""Shared agent infrastructure: result container, registry metadata and execution logging."""

from __future__ import annotations

import time
from dataclasses import dataclass, field
from datetime import datetime, timezone
from typing import Any

from sqlalchemy.orm import Session

from app.models import AgentExecution, Country, Product


class AgentInputError(Exception):
    def __init__(self, status_code: int, detail: str):
        super().__init__(detail)
        self.status_code = status_code
        self.detail = detail


def require_product(db: Session, product_id: int) -> Product:
    product = db.get(Product, product_id)
    if product is None:
        raise AgentInputError(404, f"Product {product_id} was not found.")
    return product


def require_country(db: Session, code: str) -> Country:
    country = db.get(Country, (code or "").upper())
    if country is None:
        raise AgentInputError(404, f"Country '{code}' was not found (expected ISO3 code).")
    return country


@dataclass
class AgentResult:
    output: dict[str, Any]
    sources: list[dict[str, Any]] = field(default_factory=list)
    summary: str = ""


AGENT_REGISTRY: list[dict[str, Any]] = [
    {
        "key": "orchestrator",
        "name": "Central AI Orchestrator",
        "name_zh": "中央AI协调器",
        "role_label": "Orchestration",
        "description": "Coordinates the eight specialized agents with LangGraph, merges their validated outputs into one business-intelligence report and records per-agent status, timing and data sources.",
        "capabilities": ["LangGraph state graph", "Agent error isolation and partial reports", "Executive summary and prioritized recommendations", "PDF report generation"],
        "inputs": [
            {"name": "product_id", "type": "integer", "required": True, "description": "Tracked HS4 product to analyse"},
            {"name": "country_codes", "type": "string[]", "required": False, "description": "Markets to compare (default: all)"},
            {"name": "pricing", "type": "object", "required": False, "description": "Unit cost, selling price and fee assumptions"},
            {"name": "marketing", "type": "object", "required": False, "description": "Language, channel and tone for localized copy"},
        ],
        "outputs": [
            {"name": "report", "type": "object", "required": False, "description": "Full business intelligence report JSON"},
            {"name": "agent_runs", "type": "array", "required": False, "description": "Per-agent status, duration, summary and sources"},
        ],
        "data_sources": ["UN Comtrade", "World Bank WDI", "Reference FX rates", "User datasets (labeled demo samples)"],
        "llm_optional": True,
        "status": "ready",
    },
    {
        "key": "product_discovery",
        "name": "Product Discovery Agent",
        "name_zh": "产品发现智能体",
        "role_label": "Opportunity discovery",
        "description": "Ranks tracked HS4 product categories by a transparent weighted score of import size, growth, momentum and average market opportunity.",
        "capabilities": ["Weighted product opportunity ranking", "Category filtering", "Top-market identification", "Score breakdown"],
        "inputs": [
            {"name": "category", "type": "string", "required": False, "description": "Optional category filter"},
            {"name": "limit", "type": "integer", "required": False, "description": "Number of results (default 10)"},
            {"name": "weights", "type": "object", "required": False, "description": "size, growth, momentum, market weights"},
        ],
        "outputs": [{"name": "results", "type": "array", "required": False, "description": "Ranked products with opportunity_score and breakdown"}],
        "data_sources": ["UN Comtrade", "World Bank WDI"],
        "llm_optional": False,
        "status": "ready",
    },
    {
        "key": "market_intelligence",
        "name": "Market Intelligence Agent",
        "name_zh": "市场情报智能体",
        "role_label": "Market comparison",
        "description": "Compares international markets for a product and produces explainable 0–100 opportunity scores from six normalized components with adjustable weights.",
        "capabilities": ["Explainable six-component scoring", "Adjustable weights", "Country exclusion with reasons", "Import series per market"],
        "inputs": [
            {"name": "product_id", "type": "integer", "required": True, "description": "Product to score markets for"},
            {"name": "country_codes", "type": "string[]", "required": False, "description": "ISO3 markets to compare"},
            {"name": "weights", "type": "object", "required": False, "description": "market_size, growth, momentum, economic_strength, openness, stability"},
        ],
        "outputs": [{"name": "results", "type": "array", "required": False, "description": "Ranked markets with component explanations"}],
        "data_sources": ["UN Comtrade", "World Bank WDI"],
        "llm_optional": False,
        "status": "ready",
    },
    {
        "key": "demand_forecasting",
        "name": "Demand Forecasting Agent",
        "name_zh": "需求预测智能体",
        "role_label": "Time-series forecasting",
        "description": "Forecasts annual import demand with trained models (naive, seasonal naive, moving average, log-linear trend, XGBoost), reports held-out metrics, 90% intervals and model limitations.",
        "capabilities": ["Trained XGBoost + baseline comparison", "Chronological backtesting", "Uncertainty intervals", "CSV export"],
        "inputs": [
            {"name": "product_id", "type": "integer", "required": True, "description": "Product to forecast"},
            {"name": "country_code", "type": "string", "required": True, "description": "ISO3 market"},
            {"name": "model", "type": "string", "required": False, "description": "best | naive | seasonal_naive | moving_average | linear_trend | xgboost"},
            {"name": "horizon", "type": "integer", "required": False, "description": "Forecast horizon in years (1–5, default 3)"},
        ],
        "outputs": [{"name": "forecast", "type": "array", "required": False, "description": "Forecast values with lower/upper bounds"}],
        "data_sources": ["UN Comtrade", "Trained model artefacts (XGBoost, baselines)"],
        "llm_optional": False,
        "status": "ready",
    },
    {
        "key": "competitor_analysis",
        "name": "Competitor Analysis Agent",
        "name_zh": "竞品分析智能体",
        "role_label": "Price positioning",
        "description": "Analyzes user-provided or clearly labeled demo-sample competitor records: price statistics, bands, positioning, value score and deterministic opportunities with evidence.",
        "capabilities": ["CRUD + CSV import/export", "Price bands and positioning", "Value score", "Evidence and disclaimers"],
        "inputs": [{"name": "product_id", "type": "integer", "required": True, "description": "Product whose competitor dataset is analysed"}, {"name": "target_price", "type": "number", "required": False, "description": "Planned selling price for positioning comparison"}],
        "outputs": [{"name": "positioning", "type": "array", "required": False, "description": "Per-competitor price index and tier"}, {"name": "opportunities", "type": "array", "required": False, "description": "Deterministic positioning observations"}],
        "data_sources": ["User-provided competitor data", "Labeled demo sample dataset", "Reference FX rates"],
        "llm_optional": False,
        "status": "ready",
    },
    {
        "key": "supplier_evaluation",
        "name": "Supplier Evaluation Agent",
        "name_zh": "供应商评估智能体",
        "role_label": "Supplier scoring",
        "description": "Scores suppliers on price, delivery, reliability and quality with transparent normalization, adjustable weights, grades and verification flags.",
        "capabilities": ["Weighted supplier scoring", "Verification flags", "CRUD + CSV import/export", "Evidence and assumptions"],
        "inputs": [{"name": "product_id", "type": "integer", "required": True, "description": "Product whose suppliers are evaluated"}, {"name": "weights", "type": "object", "required": False, "description": "price, delivery, reliability, quality weights"}],
        "outputs": [{"name": "results", "type": "array", "required": False, "description": "Ranked suppliers with component scores"}],
        "data_sources": ["User-provided supplier data", "Labeled demo sample dataset", "Reference FX rates"],
        "llm_optional": False,
        "status": "ready",
    },
    {
        "key": "profitability_analysis",
        "name": "Profitability Analysis Agent",
        "name_zh": "盈利能力分析智能体",
        "role_label": "Unit economics",
        "description": "Computes landed cost, duty, platform/payment fees, profit, margin, ROI and break-even price from editable assumptions and currency conversion, with scenario comparison.",
        "capabilities": ["Deterministic unit economics", "Scenario comparison", "Saved scenarios", "Verified vs estimated classification"],
        "inputs": [{"name": "unit_cost", "type": "number", "required": True, "description": "Product cost per unit in CNY"}, {"name": "selling_price", "type": "number", "required": True, "description": "Selling price per unit in the selling currency"}],
        "outputs": [{"name": "per_unit", "type": "object", "required": False, "description": "Per-unit cost, profit, margin, ROI and break-even"}],
        "data_sources": ["User assumptions", "Reference FX rates"],
        "llm_optional": False,
        "status": "ready",
    },
    {
        "key": "localized_marketing",
        "name": "Localized Marketing Agent",
        "name_zh": "本地化营销智能体",
        "role_label": "Marketing copy",
        "description": "Generates localized listings, SEO keywords, ad copy and campaign ideas in English, Chinese, Spanish, French, German and Arabic using deterministic templates or an optional cached LLM.",
        "capabilities": ["Six languages", "Marketplace/social/search/email channels", "SEO keywords and ad copy", "Offline templates + optional LLM"],
        "inputs": [{"name": "product_id", "type": "integer", "required": True, "description": "Product to promote"}, {"name": "market_country_code", "type": "string", "required": True, "description": "Target market ISO3"}, {"name": "language", "type": "string", "required": False, "description": "en | zh | es | fr | de | ar"}],
        "outputs": [{"name": "listing", "type": "object", "required": False, "description": "Localized title, bullets, description, keywords, ads and campaigns"}],
        "data_sources": ["GlobalPilot product catalog", "Optional configured LLM"],
        "llm_optional": True,
        "status": "ready",
    },
    {
        "key": "trade_intelligence",
        "name": "Trade Intelligence Agent",
        "name_zh": "贸易情报智能体",
        "role_label": "Trade flows & rules",
        "description": "Analyses historical import flows, maps products to HS codes with official lookup portals and derives data-based market constraints without ever inventing tariffs or legal requirements.",
        "capabilities": ["Import flows and shares", "HS mapping with official portals", "Data-derived constraints", "No invented tariff or legal data"],
        "inputs": [{"name": "product_id", "type": "integer", "required": True, "description": "Product to analyse"}, {"name": "country_code", "type": "string", "required": False, "description": "Market for constraint analysis"}],
        "outputs": [{"name": "top_importers", "type": "array", "required": False, "description": "Largest importers and shares"}, {"name": "constraints", "type": "array", "required": False, "description": "Data-derived considerations"}],
        "data_sources": ["UN Comtrade", "World Bank WDI", "Official tariff portals (links only)"],
        "llm_optional": False,
        "status": "ready",
    },
]

AGENT_BY_KEY = {a["key"]: a for a in AGENT_REGISTRY}


def log_execution(
    db: Session,
    *,
    agent_key: str,
    status: str,
    summary: str,
    duration_ms: int,
    sources: list[dict[str, Any]] | None = None,
    error: str | None = None,
    user_id: int | None = None,
    project_id: int | None = None,
) -> AgentExecution:
    meta = AGENT_BY_KEY.get(agent_key, {"name": "AI Research Assistant" if agent_key == "research_assistant" else agent_key})
    row = AgentExecution(
        user_id=user_id,
        project_id=project_id,
        agent_key=agent_key,
        agent_name=meta["name"],
        status=status,
        summary=(summary or "")[:2000],
        sources=[s.get("name", "") for s in (sources or [])][:8],
        error=(error or None) and str(error)[:1000],
        duration_ms=int(duration_ms),
    )
    db.add(row)
    db.commit()
    db.refresh(row)
    return row


def timed(fn, *args, **kwargs):
    """Utility to time a callable and return (result, duration_ms)."""
    start = time.perf_counter()
    result = fn(*args, **kwargs)
    return result, int((time.perf_counter() - start) * 1000)


def now_utc() -> datetime:
    return datetime.now(timezone.utc)
