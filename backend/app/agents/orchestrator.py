"""Central AI orchestrator built with LangGraph.

A typed StateGraph runs eight specialized agents in sequence, isolates failures per node
(partial reports instead of crashed requests), logs every execution and synthesizes a
business-intelligence report with executive summary, recommendations, assumptions and sources.
"""

from __future__ import annotations

import time
from typing import Any, TypedDict

from langgraph.graph import END, START, StateGraph
from sqlalchemy.orm import Session

from app.agents import (
    competitor_analysis,
    demand_forecasting,
    localized_marketing,
    market_intelligence,
    product_discovery,
    profitability_analysis,
    supplier_evaluation,
    trade_intelligence,
)
from app.agents.base import AGENT_BY_KEY, AgentInputError, log_execution
from app.models import Country, Product, User
from app.services import assistant as assistant_service
from app.services import profitability as profitability_service
from app.services import scoring
from app.services.serializers import now_iso, product_out


class ReportState(TypedDict, total=False):
    request: dict[str, Any]
    db: Any
    user_id: int | None
    product_id: int
    product: Any
    title: str
    status: str
    generated_at: str
    discovery: dict[str, Any] | None
    market_analysis: dict[str, Any] | None
    target_market: dict[str, Any] | None
    forecast: dict[str, Any] | None
    trade_intelligence: dict[str, Any] | None
    competitors: dict[str, Any] | None
    suppliers: dict[str, Any] | None
    profitability: dict[str, Any] | None
    marketing: dict[str, Any] | None
    research_assistant: dict[str, Any] | None
    agent_runs: list[dict[str, Any]]
    recommendations: list[dict[str, Any]]
    assumptions: list[str]
    limitations: list[str]
    data_sources: list[dict[str, Any]]
    executive_summary: list[str]


# ---------------------------------------------------------------------------
# Node helper
# ---------------------------------------------------------------------------
def _node(state: ReportState, agent_key: str, fn, *, skip_reason: str | None = None) -> dict[str, Any]:
    meta = AGENT_BY_KEY[agent_key]
    runs = list(state.get("agent_runs") or [])
    start = time.perf_counter()
    if skip_reason is not None:
        runs.append(
            {
                "agent_key": agent_key, "agent_name": meta["name"], "status": "skipped",
                "duration_ms": 0, "summary": skip_reason, "data_sources": [], "error": None,
            }
        )
        return {"agent_runs": runs}
    try:
        out = fn(state)
        duration = int((time.perf_counter() - start) * 1000)
        runs.append(
            {
                "agent_key": agent_key, "agent_name": meta["name"], "status": "completed",
                "duration_ms": duration, "summary": out.pop("_summary", ""),
                "data_sources": [s.get("name", "") for s in out.pop("_sources", []) if s.get("name")],
                "error": None,
            }
        )
        out["agent_runs"] = runs
        return out
    except Exception as exc:  # isolate agent failures
        duration = int((time.perf_counter() - start) * 1000)
        message = getattr(exc, "detail", None) or str(exc) or exc.__class__.__name__
        runs.append(
            {
                "agent_key": agent_key, "agent_name": meta["name"], "status": "failed",
                "duration_ms": duration, "summary": f"Agent failed: {message}"[:300],
                "data_sources": [], "error": str(message)[:500],
            }
        )
        return {"agent_runs": runs}


# ---------------------------------------------------------------------------
# Nodes
# ---------------------------------------------------------------------------
def node_product_discovery(state: ReportState) -> dict[str, Any]:
    def fn(st: ReportState) -> dict[str, Any]:
        res = product_discovery.run(st["db"], limit=20)
        return {"discovery": {"results": res.output["results"], "methodology": res.output["methodology"]}, "_summary": res.summary, "_sources": res.sources}

    return _node(state, "product_discovery", fn)


def node_market_intelligence(state: ReportState) -> dict[str, Any]:
    def fn(st: ReportState) -> dict[str, Any]:
        req = st["request"]
        res = market_intelligence.run(
            st["db"], product=st["product"], country_codes=req.get("country_codes"),
            weights=req.get("market_weights"), window_years=5,
        )
        output = res.output
        if not output["results"]:
            reasons = "; ".join(f"{e['country_code']}: {e['reason']}" for e in output["excluded"][:5])
            raise AgentInputError(422, f"No market had sufficient import data for HS {st['product'].hs_code}. {reasons}")
        requested_target = req.get("target_market")
        chosen = None
        if requested_target:
            chosen = next((r for r in output["results"] if r["country_code"] == requested_target), None)
            if chosen is None:
                excluded_reason = next((e["reason"] for e in output["excluded"] if e["country_code"] == requested_target), None)
                raise AgentInputError(
                    422,
                    f"target_market {requested_target} is not among the scored markets" + (f" ({excluded_reason})" if excluded_reason else " (not requested in country_codes)."),
                )
        if chosen is None:
            chosen = output["results"][0]
        target = {"code": chosen["country_code"], "name_en": chosen["country_name"], "name_zh": chosen["name_zh"]}
        return {"market_analysis": output, "target_market": target, "_summary": res.summary, "_sources": res.sources}

    return _node(state, "market_intelligence", fn)


def node_demand_forecasting(state: ReportState) -> dict[str, Any]:
    target = state.get("target_market")
    if not target:
        return _node(state, "demand_forecasting", lambda s: {}, skip_reason="Skipped because no target market could be selected.")

    def fn(st: ReportState) -> dict[str, Any]:
        req = st["request"]
        res = demand_forecasting.run(st["db"], product=st["product"], country_code=target["code"], model=req.get("forecast_model", "best"), horizon=int(req.get("forecast_horizon", 3)), persist=False)
        return {"forecast": res.output, "_summary": res.summary, "_sources": res.sources}

    return _node(state, "demand_forecasting", fn)


def node_trade_intelligence(state: ReportState) -> dict[str, Any]:
    def fn(st: ReportState) -> dict[str, Any]:
        target = st.get("target_market")
        res = trade_intelligence.run(st["db"], product=st["product"], country_code=target["code"] if target else None)
        return {"trade_intelligence": res.output, "_summary": res.summary, "_sources": res.sources}

    return _node(state, "trade_intelligence", fn)


def node_competitor_analysis(state: ReportState) -> dict[str, Any]:
    def fn(st: ReportState) -> dict[str, Any]:
        req = st["request"]
        pricing = req.get("pricing") or {}
        res = competitor_analysis.run(
            st["db"], product=st["product"], include_demo=bool(req.get("include_demo_data", True)),
            user_id=st.get("user_id"), target_price=pricing.get("selling_price"), currency=pricing.get("currency", "USD"),
        )
        output = res.output
        section: dict[str, Any]
        if output.get("count", 0) == 0:
            section = {"status": "no_data", "disclaimer": output.get("disclaimer", "No competitor data is available.")}
        else:
            section = output
        return {"competitors": section, "_summary": res.summary, "_sources": res.sources}

    return _node(state, "competitor_analysis", fn)


def node_supplier_evaluation(state: ReportState) -> dict[str, Any]:
    def fn(st: ReportState) -> dict[str, Any]:
        req = st["request"]
        res = supplier_evaluation.run(
            st["db"], product=st["product"], weights=req.get("supplier_weights"),
            include_demo=bool(req.get("include_demo_data", True)), user_id=st.get("user_id"),
        )
        output = res.output
        section: dict[str, Any]
        if not output.get("results"):
            section = {"status": "no_data", "disclaimer": output.get("disclaimer", "No supplier data is available.")}
        else:
            section = output
        return {"suppliers": section, "_summary": res.summary, "_sources": res.sources}

    return _node(state, "supplier_evaluation", fn)


def node_profitability_analysis(state: ReportState) -> dict[str, Any]:
    pricing = state["request"].get("pricing")
    if not pricing:
        res = _node(state, "profitability_analysis", lambda s: {}, skip_reason="Skipped because no pricing assumptions were provided.")
        res["profitability"] = {"status": "not_provided", "message": "No pricing assumptions were provided. Enter unit cost and selling price to include profitability analysis."}
        return res

    def fn(st: ReportState) -> dict[str, Any]:
        payload = dict(pricing)
        payload["product_id"] = st["product"].id
        result = profitability_service.calculate_profitability(st["db"], payload)
        pu = result["per_unit"]
        summary = f"Unit economics in {result['currency']}: profit {pu['profit']:.2f}/unit, margin {pu['profit_margin_pct']:.2f}%, landed cost {pu['landed_cost']:.2f}, break-even price {pu['break_even_price']}."
        sources = [
            {"name": "User-provided pricing assumptions", "url": "", "detail": "Unit cost, selling price and fee assumptions entered for the report."},
            {"name": "Reference exchange rates — Frankfurter (ECB) + ExchangeRate-API open access", "url": "https://api.frankfurter.app", "detail": "Stored USD-based reference rates."},
        ]
        return {"profitability": result, "_summary": summary, "_sources": sources}

    return _node(state, "profitability_analysis", fn)


def node_localized_marketing(state: ReportState) -> dict[str, Any]:
    target = state.get("target_market")
    if not target:
        return _node(state, "localized_marketing", lambda s: {}, skip_reason="Skipped because no target market could be selected.")

    def fn(st: ReportState) -> dict[str, Any]:
        req = st["request"]
        opts = req.get("marketing") or {}
        res = localized_marketing.run(
            st["db"], product=st["product"], market_country_code=target["code"],
            language=opts.get("language", "en"), channel=opts.get("channel", "marketplace"),
            tone=opts.get("tone", "professional"), features=opts.get("features") or [],
            use_llm=req.get("use_llm", "auto"),
        )
        listing = res.output["listing"]
        section = {"status": "completed", **res.output}
        _ = listing
        return {"marketing": section, "_summary": res.summary, "_sources": res.sources}

    return _node(state, "localized_marketing", fn)


def node_research_assistant(state: ReportState) -> dict[str, Any]:
    question = (state["request"].get("research_question") or "").strip()
    if not question:
        return _skipped_assistant(state)

    def fn(st: ReportState) -> dict[str, Any]:
        req = st["request"]
        target = st.get("target_market")
        user = None
        if st.get("user_id"):
            user = st["db"].get(User, st["user_id"])
        result = assistant_service.research_chat(
            st["db"], question, product_id=st["product_id"], market_code=target["code"] if target else None,
            use_llm=req.get("use_llm", "auto"), user=user, include_demo=bool(req.get("include_demo_data", True)),
        )
        section = {"question": question, "answer": result["answer"], "citations": result["citations"]}
        return {"research_assistant": section, "_summary": f"Answered a grounded research question in {result['mode']} mode ({len(result['citations'])} citation(s)).", "_sources": []}

    return _node(state, "research_assistant", fn)


def _skipped_assistant(state: ReportState) -> dict[str, Any]:
    meta = AGENT_BY_KEY["research_assistant"]
    runs = list(state.get("agent_runs") or [])
    runs.append(
        {
            "agent_key": "research_assistant", "agent_name": meta["name"], "status": "skipped", "duration_ms": 0,
            "summary": "Skipped because no research question was provided.", "data_sources": [], "error": None,
        }
    )
    return {"agent_runs": runs, "research_assistant": None}


def node_synthesize(state: ReportState) -> dict[str, Any]:
    start = time.perf_counter()
    req = state["request"]
    product: Product = state["product"]
    runs = list(state.get("agent_runs") or [])
    ma = state.get("market_analysis") or {}
    results = ma.get("results") or []
    target = state.get("target_market")
    fc = state.get("forecast")
    ti = state.get("trade_intelligence")
    comp = state.get("competitors")
    sup = state.get("suppliers")
    prof = state.get("profitability")
    mk = state.get("marketing")
    pricing = req.get("pricing")

    bullets: list[str] = []
    if results:
        top = results[0]
        weights_desc = ", ".join(f"{k} {v:.0%}" for k, v in ma.get("weights", {}).items())
        bullets.append(
            f"{product.name_en} (HS {product.hs_code}) shows the strongest market opportunity in {top['country_name']}: "
            f"{top['score']}/100 (grade {top['grade']}), with {top['latest_year']} imports of US${top['latest_imports_usd'] / 1e9:,.2f}B and an import CAGR of "
            f"{top['import_cagr_pct'] if top['import_cagr_pct'] is not None else 'n/a'}%. {len(results)} markets were compared (weights: {weights_desc})."
        )
        if len(results) > 1:
            second = results[1]
            bullets.append(f"{second['country_name']} ranks second with {second['score']}/100 (grade {second['grade']}), {top['score'] - second['score']:.1f} points behind the leader.")
    if fc:
        bullets.append(fc["interpretation"] + (f" Held-out backtest WAPE for this series is {fc['metrics']['wape_pct']}%." if fc["metrics"].get("wape_pct") is not None else ""))
    if ti and ti.get("top_importers"):
        leader = ti["top_importers"][0]
        bullets.append(f"Trade intelligence: in {ti.get('year')}, {leader['country_name']} accounted for {leader['share_pct']}% of tracked imports of this product (US${leader['value'] / 1e9:,.2f}B).")
    if isinstance(comp, dict) and comp.get("count"):
        demo_note = " The dataset includes labeled demo sample records." if any(p.get("source_type") == "demo_sample" for p in comp.get("positioning", [])) else ""
        bullets.append(f"Competitor dataset ({comp['count']} records, {comp['currency']}): median price {comp['stats']['median_price']:,.2f}, range {comp['stats']['min_price']:,.2f}–{comp['stats']['max_price']:,.2f}.{demo_note}")
    if isinstance(sup, dict) and sup.get("results"):
        first = sup["results"][0]
        demo_note = " Includes demo sample supplier records." if "demo_sample" in first.get("flags", []) else ""
        bullets.append(f"Top-ranked supplier: {first['name']} — {first['total_score']}/100 (grade {first['grade']}).{demo_note}")
    if isinstance(prof, dict) and prof.get("per_unit"):
        pu = prof["per_unit"]
        cur = prof["currency"]
        bullets.append(f"At a selling price of {cur} {pu['selling_price']:,.2f}, unit profit is {cur} {pu['profit']:,.2f} (margin {pu['profit_margin_pct']:.2f}%, ROI {pu['roi_pct']}%, break-even price {cur} {pu['break_even_price']}).")
    elif isinstance(prof, dict):
        bullets.append("Profitability was not assessed because no pricing assumptions were provided; the recommendations below flag this gap.")
    if mk and mk.get("listing"):
        bullets.append(f"Localized {mk['language_label']} marketing copy for {mk['market']['name_en']} was generated in {mk['mode']} mode and is included for review.")
    executive_summary = bullets[:8]

    # -------- recommendations (rule-based, traceable to agent outputs) --------
    recs: list[dict[str, Any]] = []
    if results:
        top = results[0]
        comps = top["components"]
        strongest = sorted(comps, key=lambda k: -comps[k]["contribution"])[:2]
        weakest = min(comps, key=lambda k: comps[k]["normalized"])
        recs.append(
            {
                "title": f"Prioritize {top['country_name']} as the lead market",
                "detail": (
                    f"Enter {top['country_name']} first: opportunity score {top['score']}/100 (grade {top['grade']}, rank #{top['rank']} of {len(results)}). "
                    f"Strongest drivers are {scoring.COMPONENT_LABELS[strongest[0]]} ({comps[strongest[0]]['normalized']:.0f}/100) and {scoring.COMPONENT_LABELS[strongest[1]]} ({comps[strongest[1]]['normalized']:.0f}/100); "
                    f"the main constraint is {scoring.COMPONENT_LABELS[weakest]} ({comps[weakest]['normalized']:.0f}/100). Validate the entry plan with local pricing and compliance checks."
                ),
                "priority": "high",
                "basis": [f"Market Intelligence Agent: {top['country_code']} score {top['score']} (UN Comtrade + World Bank {top['latest_year']})"],
            }
        )
        if len(results) > 1:
            second = results[1]
            recs.append(
                {
                    "title": f"Keep {second['country_name']} as a secondary market candidate",
                    "detail": f"{second['country_name']} scores {second['score']}/100 (grade {second['grade']}, rank #{second['rank']}). Use it to diversify demand risk and compare logistics costs before committing.",
                    "priority": "medium",
                    "basis": [f"Market Intelligence Agent: {second['country_code']} score {second['score']}"],
                }
            )
    if fc:
        last = fc["forecast"][-1]
        recs.append(
            {
                "title": f"Plan around the {fc['frequency']} demand outlook for {target['name_en'] if target else fc['country']['name_en']}",
                "detail": (
                    f"The {fc['model_label']} model projects US${last['value'] / 1e9:,.2f}B of imports in {last['year']} "
                    f"(90% interval US${last['lower'] / 1e9:,.2f}B–US${last['upper'] / 1e9:,.2f}B). "
                    "Treat this as a demand proxy for planning and stress-test pessimistic and optimistic scenarios."
                ),
                "priority": "high",
                "basis": [f"Demand Forecasting Agent: {fc['model_used']} model" + (f", held-out WAPE {fc['metrics']['wape_pct']}%" if fc['metrics'].get('wape_pct') is not None else "")],
            }
        )
    if isinstance(prof, dict) and prof.get("per_unit"):
        pu = prof["per_unit"]
        cur = prof["currency"]
        if pu["profit_margin_pct"] < 0:
            recs.append(
                {
                    "title": "Rework pricing before launch: the current assumptions are loss-making",
                    "detail": f"At {cur} {pu['selling_price']:,.2f} the unit loss is {cur} {abs(pu['profit']):,.2f} (margin {pu['profit_margin_pct']:.2f}%). Increase the selling price above the break-even level of {cur} {pu['break_even_price']} or reduce landed, platform and marketing costs.",
                    "priority": "high",
                    "basis": [f"Profitability Analysis Agent: margin {pu['profit_margin_pct']}%, break-even {pu['break_even_price']}"],
                }
            )
        elif pu["profit_margin_pct"] < 15:
            recs.append(
                {
                    "title": "Protect a thin margin before scaling",
                    "detail": f"The current margin is {pu['profit_margin_pct']:.2f}% (profit {cur} {pu['profit']:,.2f}/unit, break-even {cur} {pu['break_even_price']}). Negotiate supplier prices, optimise freight or test a higher price point; confirm duty and fee assumptions.",
                    "priority": "medium",
                    "basis": [f"Profitability Analysis Agent: margin {pu['profit_margin_pct']}%"],
                }
            )
        else:
            recs.append(
                {
                    "title": "Confirm the cost assumptions behind the projected margin",
                    "detail": f"The assumptions imply a margin of {pu['profit_margin_pct']:.2f}% ({cur} {pu['profit']:,.2f}/unit). Replace estimated duty, fee and exchange-rate assumptions with verified figures before committing capital.",
                    "priority": "medium",
                    "basis": [f"Profitability Analysis Agent: margin {pu['profit_margin_pct']}%, ROI {pu['roi_pct']}%"],
                }
            )
    elif isinstance(prof, dict):
        recs.append(
            {
                "title": "Complete the business case with pricing assumptions",
                "detail": "Enter unit cost, selling price, freight and fee assumptions in the Profitability calculator or re-run this report with pricing so the unit economics can be evaluated.",
                "priority": "medium",
                "basis": ["Profitability Analysis Agent: not provided"],
            }
        )
    if isinstance(comp, dict) and comp.get("count") and comp.get("opportunities"):
        recs.append(
            {
                "title": "Position the offer against the observed competitive set",
                "detail": comp["opportunities"][0] + (" (Dataset includes demo sample records — replace with your own authorized data before deciding.)" if any(p.get("source_type") == "demo_sample" for p in comp.get("positioning", [])) else ""),
                "priority": "medium",
                "basis": [f"Competitor Analysis Agent: {comp['count']} records, median {comp['stats']['median_price']} {comp['currency']}"],
            }
        )
    else:
        recs.append(
            {
                "title": "Collect competitor price evidence",
                "detail": "Upload authorized competitor records (name, marketplace, price, rating, reviews) in the Competitor Analysis module to benchmark your planned price.",
                "priority": "low",
                "basis": ["Competitor Analysis Agent: no dataset available"],
            }
        )
    if isinstance(sup, dict) and sup.get("results"):
        first = sup["results"][0]
        demo = "demo_sample" in first.get("flags", [])
        recs.append(
            {
                "title": f"Shortlist supplier '{first['name']}' for document verification" if not demo else f"Use the demo supplier ranking as a template and add real supplier quotes",
                "detail": (
                    (f"Top-ranked supplier: {first['total_score']}/100 (grade {first['grade']}), price US${first['components']['price']['raw_usd']}/unit, lead time {first['components']['delivery']['raw']} days. Request certificates, audit documents and sample orders before committing."
                     if not demo else
                     f"The current ranking is based on fictional demo sample suppliers (top: {first['name']}, {first['total_score']}/100). Replace them with real quotes including price, lead time, on-time rate and defect rate to obtain a meaningful evaluation.")
                ),
                "priority": "medium",
                "basis": [f"Supplier Evaluation Agent: {len(sup['results'])} suppliers evaluated; flags: {', '.join(first.get('flags', []))}"],
            }
        )
    elif isinstance(sup, dict):
        recs.append(
            {
                "title": "Collect comparable supplier quotes",
                "detail": "Add at least three suppliers with price, currency, lead time, on-time rate and defect rate in the Supplier Evaluation module so weighted scoring is meaningful.",
                "priority": "low",
                "basis": ["Supplier Evaluation Agent: no supplier records"],
            }
        )
    recs.append(
        {
            "title": "Verify tariffs, certifications and import requirements officially",
            "detail": "GlobalPilot AI does not provide tariff rates or legal requirements. Check the official customs/tariff portals linked in the Trade Intelligence section and enter the verified duty rate in the profitability calculator.",
            "priority": "medium",
            "basis": ["Trade Intelligence Agent: official lookup portals only; no rates reproduced"],
        }
    )
    if mk and mk.get("listing"):
        recs.append(
            {
                "title": f"Review the {mk['language_label']} listing before publishing",
                "detail": "The marketing draft uses catalog facts only. Confirm specifications, package contents, warranty and delivery terms with verified supplier documentation and localize proper nouns before going live.",
                "priority": "low",
                "basis": [f"Localized Marketing Agent: {mk['language_label']} copy in {mk['mode']} mode"],
            }
        )
    priority_order = {"high": 0, "medium": 1, "low": 2}
    recs = sorted(recs, key=lambda r: priority_order.get(r["priority"], 3))[:10]

    # -------- assumptions / limitations / sources --------
    assumptions: list[str] = []
    market_weights = ma.get("weights", {})
    assumptions.append(
        "Market opportunity weights"
        + (" (custom): " if req.get("market_weights") else " (default): ")
        + ", ".join(f"{k} {v:.2f}" for k, v in market_weights.items())
        + f"; growth window {ma.get('window_years', 5)} years; scores are normalized relative to the compared markets."
    )
    if isinstance(sup, dict) and sup.get("weights"):
        assumptions.append("Supplier evaluation weights: " + ", ".join(f"{k} {v:.2f}" for k, v in sup["weights"].items()) + ".")
    if isinstance(comp, dict) and comp.get("count") and isinstance(prof, dict) and prof.get("per_unit") and pricing:
        assumptions.append(f"Target price for competitor positioning was set to the user-provided selling price ({pricing.get('currency')} {pricing.get('selling_price')}).")
    if isinstance(prof, dict) and prof.get("assumptions"):
        assumptions.extend([f"Pricing: {a}" for a in prof["assumptions"][:5]])
    if fc:
        assumptions.append(f"Forecast: annual one-step-ahead evaluation, model '{fc['model_used']}' requested as '{fc['model_requested']}', horizon {req.get('forecast_horizon', 3)} year(s).")
    if req.get("include_demo_data", True):
        assumptions.append("Demo sample supplier and competitor records (fictional, clearly labeled 'demo_sample') may be included where no user-provided records exist.")
    else:
        assumptions.append("Demo sample datasets were excluded; only user-provided competitor/supplier records (if any) were used.")
    if req.get("research_question"):
        assumptions.append(f"Research question answered by the assistant in '{state.get('research_assistant_mode', 'grounded')}' mode using this project's data.")

    limitations: list[str] = [
        "International import statistics (UN Comtrade) are a trade-based demand proxy, not direct measurements of consumer sales.",
        "Trade data is annual at HS4 category level for 40 reporting economies (2015–2025); monthly seasonality and national 6/8/10-digit tariff lines are not modelled.",
        "Tariff rates, certification requirements and legal restrictions are not included; only official lookup portals are linked.",
        "Market and product opportunity scores are relative weighted scores within the compared set and are not profit guarantees.",
        "Competitor and supplier analyses rely exclusively on user-provided or clearly labeled demo sample data; no marketplace was scraped and no records were invented.",
    ]
    if fc:
        limitations.extend(fc.get("limitations", [])[:3])
    if isinstance(comp, dict) and comp.get("disclaimer"):
        limitations.append("Competitor disclaimer: " + comp["disclaimer"][:400])
    if isinstance(sup, dict) and sup.get("disclaimer"):
        limitations.append("Supplier disclaimer: " + sup["disclaimer"][:400])
    if isinstance(sup, dict) and any("demo_sample" in r.get("flags", []) for r in sup.get("results", [])):
        limitations.append("Supplier ranking includes fictional demo sample records and must not be used as real sourcing evidence.")
    if isinstance(comp, dict) and any(p.get("source_type") == "demo_sample" for p in comp.get("positioning", [])):
        limitations.append("Competitor analysis includes fictional demo sample records and must not be used as real market evidence.")

    # collect sources from completed agents + core sources
    sources_seen: dict[tuple[str, str], dict[str, Any]] = {}

    def _add_source(s: dict[str, Any]) -> None:
        name = str(s.get("name") or "").strip()
        if not name:
            return
        key = (name, str(s.get("url") or ""))
        if key not in sources_seen:
            sources_seen[key] = {k: v for k, v in s.items() if v is not None}

    for s in (scoring.COMTRADE_SOURCE, scoring.WORLDBANK_SOURCE):
        _add_source(s)
    _add_source({"name": "Reference exchange rates — Frankfurter (ECB) + ExchangeRate-API open access", "url": "https://api.frankfurter.app", "license": "ECB reference rates (public) / ExchangeRate-API open access terms"})
    for section in (ma, fc, comp, sup, prof, mk):
        if isinstance(section, dict):
            for s in section.get("sources", []) or []:
                if isinstance(s, dict):
                    _add_source(s)

    failed = [r for r in runs if r["status"] == "failed"]
    status = "completed" if not failed and results else "partial"
    title = f"{product.name_en} ({product.hs_code}) — Market & Business Intelligence Report" + (f" | Lead market: {target['name_en']}" if target else "")

    orchestrator_duration = int((time.perf_counter() - start) * 1000)
    total_duration = sum(int(r["duration_ms"]) for r in runs) + orchestrator_duration
    runs.append(
        {
            "agent_key": "orchestrator", "agent_name": AGENT_BY_KEY["orchestrator"]["name"], "status": "completed" if results else "skipped",
            "duration_ms": max(orchestrator_duration, 1),
            "summary": f"Synthesized report with status '{status}': {len([r for r in runs if r['status'] == 'completed'])} agent(s) completed, {len([r for r in runs if r['status'] == 'skipped'])} skipped, {len(failed)} failed; {len(recs)} recommendations; {len(sources_seen)} data source(s); total agent time {total_duration} ms.",
            "data_sources": list({s for r in runs for s in r.get("data_sources", [])})[:8], "error": None,
        }
    )

    return {
        "title": title,
        "status": status,
        "generated_at": now_iso(),
        "executive_summary": executive_summary,
        "recommendations": recs,
        "assumptions": assumptions,
        "limitations": limitations,
        "data_sources": list(sources_seen.values()),
        "agent_runs": runs,
    }


# ---------------------------------------------------------------------------
# Graph
# ---------------------------------------------------------------------------
def _build_graph():
    g = StateGraph(ReportState)
    g.add_node("product_discovery", node_product_discovery)
    g.add_node("market_intelligence", node_market_intelligence)
    g.add_node("demand_forecasting", node_demand_forecasting)
    g.add_node("trade_intelligence", node_trade_intelligence)
    g.add_node("competitor_analysis", node_competitor_analysis)
    g.add_node("supplier_evaluation", node_supplier_evaluation)
    g.add_node("profitability_analysis", node_profitability_analysis)
    g.add_node("localized_marketing", node_localized_marketing)
    g.add_node("research_assistant", node_research_assistant)
    g.add_node("synthesize", node_synthesize)
    g.add_edge(START, "product_discovery")
    g.add_edge("product_discovery", "market_intelligence")
    g.add_edge("market_intelligence", "demand_forecasting")
    g.add_edge("demand_forecasting", "trade_intelligence")
    g.add_edge("trade_intelligence", "competitor_analysis")
    g.add_edge("competitor_analysis", "supplier_evaluation")
    g.add_edge("supplier_evaluation", "profitability_analysis")
    g.add_edge("profitability_analysis", "localized_marketing")
    g.add_edge("localized_marketing", "research_assistant")
    g.add_edge("research_assistant", "synthesize")
    g.add_edge("synthesize", END)
    return g.compile()


_GRAPH = None


def get_graph():
    global _GRAPH
    if _GRAPH is None:
        _GRAPH = _build_graph()
    return _GRAPH


def run_report(db: Session, request: dict[str, Any], *, product: Product, user_id: int | None = None) -> dict[str, Any]:
    """Execute the LangGraph orchestration and persist execution audit rows. Returns the report JSON."""
    state: ReportState = {
        "request": request,
        "db": db,
        "user_id": user_id,
        "product_id": product.id,
        "product": product,
        "agent_runs": [],
    }
    graph = get_graph()
    final: ReportState = graph.invoke(state)

    # persist agent execution audit rows
    project_id = request.get("project_id") if user_id else None
    for run in final.get("agent_runs", []):
        try:
            log_execution(
                db, agent_key=run["agent_key"], status=run["status"], summary=run.get("summary", ""),
                duration_ms=int(run.get("duration_ms", 0)),
                sources=[{"name": n} for n in run.get("data_sources", [])],
                error=run.get("error"), user_id=user_id, project_id=project_id,
            )
        except Exception:
            db.rollback()

    product: Product = final["product"]
    report: dict[str, Any] = {
        "id": None,
        "title": final.get("title") or f"{product.name_en} ({product.hs_code}) — Market & Business Intelligence Report",
        "generated_at": final.get("generated_at") or now_iso(),
        "status": final.get("status", "partial"),
        "product": product_out(product),
        "target_market": final.get("target_market"),
        "executive_summary": final.get("executive_summary", []),
        "market_analysis": final.get("market_analysis") or {
            "product": {"id": product.id, "hs_code": product.hs_code, "name_en": product.name_en, "name_zh": product.name_zh, "category": product.category},
            "weights": scoring.DEFAULT_MARKET_WEIGHTS, "window_years": 5, "results": [], "excluded": [],
            "methodology": scoring._market_methodology(scoring.DEFAULT_MARKET_WEIGHTS, 5), "generated_at": now_iso(),
            "sources": [scoring.COMTRADE_SOURCE, scoring.WORLDBANK_SOURCE],
        },
        "forecast": final.get("forecast") or {"status": "unavailable", "message": "Forecast could not be generated because no target market was selected or the series has insufficient history."},
        "trade_intelligence": final.get("trade_intelligence") or {
            "hs_mapping": {"hs_code": product.hs_code, "name_en": product.name_en, "name_zh": product.name_zh, "official_lookup": scoring.OFFICIAL_HS_LOOKUP},
            "top_importers": [], "constraints": [], "notes": ["Trade intelligence could not be completed."],
        },
        "competitors": final.get("competitors") or {"status": "not_provided"},
        "suppliers": final.get("suppliers") or {"status": "not_provided"},
        "profitability": final.get("profitability") or {"status": "not_provided", "message": "No pricing assumptions were provided."},
        "marketing": final.get("marketing") or {"status": "unavailable"},
        "research_assistant": final.get("research_assistant"),
        "recommendations": final.get("recommendations", []),
        "assumptions": final.get("assumptions", []),
        "limitations": final.get("limitations", []),
        "data_sources": final.get("data_sources", []),
        "agent_runs": final.get("agent_runs", []),
    }
    return report
