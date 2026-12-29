# AGENTS.md — Runtime AI Agents & Development Conventions

GlobalPilot AI (智航跨境) coordinates **eight specialized application agents** through a **central orchestrator** built with LangGraph. This file documents those runtime agents, how new agents must be written, and the conventions the team follows. It is not a description of who develops the project — the project is developed by **Team Newton, Yunnan University** (see `README.md` and `CONTRIBUTING.md`).

## 1. The eight specialized agents + orchestrator

| # | Key | Name | Responsibility | Core computation (deterministic) | Data sources | LLM? |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | `product_discovery` | Product Discovery Agent | Rank HS4 products by import opportunity | Weighted score: size 30 %, growth 30 %, momentum 20 %, average market score 20 % (adjustable) | UN Comtrade, World Bank | No |
| 2 | `market_intelligence` | Market Intelligence Agent | Compare markets for a product with explainable 0–100 scores | Six normalized components (market size, growth, momentum, economic strength, openness, stability) with adjustable weights; grades A–D; exclusions with reasons | UN Comtrade, World Bank | No |
| 3 | `demand_forecasting` | Demand Forecasting Agent | Forecast annual import demand with uncertainty | XGBoost (pooled, selected on validation WAPE) + naive, seasonal naive, moving average, log-linear trend; held-out backtests; 90 % residual intervals; limitations | UN Comtrade, trained artefacts | No |
| 4 | `trade_intelligence` | Trade Intelligence Agent | Trade flows, HS mapping, market constraints | Top importers and shares, HS4 mapping, official tariff portal links, deterministic constraints from trade/macro data — **never invented tariffs or legal rules** | UN Comtrade, World Bank, official portals (links only) | No |
| 5 | `competitor_analysis` | Competitor Analysis Agent | Price positioning on a user-provided / labeled demo dataset | Price stats, bands, price index, value score, deterministic opportunities, evidence, disclaimers | User records + `demo_sample` data, FX | No |
| 6 | `supplier_evaluation` | Supplier Evaluation Agent | Transparent weighted supplier scoring | Price 30 %, delivery 20 %, reliability 30 %, quality 20 % (adjustable); grades, flags, evidence | User records + `demo_sample` data, FX | No |
| 7 | `profitability_analysis` | Profitability Analysis Agent | Unit economics and scenario comparison | Landed cost, duty, platform/payment fees, profit, margin, ROI, break-even price (pure arithmetic) | User assumptions, FX | No |
| 8 | `localized_marketing` | Localized Marketing Agent | Localized listings, SEO, ads, campaigns | Deterministic templates in en/zh/es/fr/de/ar, 4 channels, 3 tones; optional cached LLM enhancement with sanitization and offline fallback | Product catalog, user features | Optional |
| — | `orchestrator` | Central AI Orchestrator | Run the eight agents, isolate failures, synthesize the report | LangGraph `StateGraph`; per-agent timing/status/error capture; executive summary; prioritized recommendations; assumptions; limitations; sources; PDF export | All of the above | Optional (via research assistant) |
| — | *(service)* | AI Research Assistant | Answer business questions from project data | Intent detection + deterministic grounded answers with citations/evidence; optional cached LLM rephrasing | Platform data + user context | Optional |

The research assistant is a service called by the orchestrator and is **not** listed in `agent_runs`; a report always contains exactly **9** entries: the eight agents plus the orchestrator.

## 2. Where the agents live

```
backend/app/agents/
├── base.py                    # AgentResult, registry metadata (GET /agents), execution logging, input errors
├── product_discovery.py       # run(db, ...) -> AgentResult
├── market_intelligence.py
├── demand_forecasting.py
├── competitor_analysis.py
├── supplier_evaluation.py
├── profitability_analysis.py
├── localized_marketing.py
├── trade_intelligence.py
└── orchestrator.py            # LangGraph StateGraph, nodes, synthesis, run_report()
```

Core deterministic logic lives in `backend/app/services/` (`scoring.py`, `forecasting.py`, `profitability.py`, `competitor.py`, `supplier.py`, `marketing.py`, `assistant.py`, `llm.py`, `pdf.py`). Agent modules are thin, typed wrappers around those services.

## 3. Contract for every agent

1. **Typed input and output.** Inputs are validated with Pydantic schemas (`backend/app/schemas/api.py`) at the API boundary; outputs are JSON-serializable dictionaries following `API_CONTRACT.md`.
2. **Return an `AgentResult`** (`output`, `sources`, `summary`) from `run(...)`. Include at least one `sources` entry whenever external data or user datasets are used.
3. **Fail loudly, isolate failures.** Raise `AgentInputError(status_code, detail)` for invalid input (404 unknown product/country, 422 validation, 401 for dataset agents without auth). The orchestrator catches exceptions per node, records `status: "failed"` with `error`, and marks the report `partial`.
4. **Log execution.** Standalone runs (`POST /agents/run`) and orchestrator nodes write an `agent_executions` row (agent key, status, summary, duration, sources, error). Keep `summary` short and factual.
5. **No invented facts.** Never fabricate prices, suppliers, competitors, tariffs, legal requirements, accuracy metrics or sources. Demo datasets must carry an explicit `demo_sample` flag; tariffs are only linked via official portals.
6. **LLM optional.** Only `localized_marketing` and the research assistant may call the configured LLM client (`app/services/llm.py`), which caches responses in `ai_cache` and returns `None` on any failure so the caller falls back to deterministic offline output. Arithmetic, scoring, forecasting, PDF text and recommendations are always computed in Python.
7. **Register metadata.** Add the agent to `AGENT_REGISTRY` in `base.py` (name, bilingual name, description, capabilities, inputs, outputs, data sources, `llm_optional`, status) so it appears in `GET /api/v1/agents`.
8. **Test it.** Add unit tests for the service logic and integration tests for the API path; update `API_CONTRACT.md`, `README.md` and `docs/COMPETITION_DEMO.md` if behaviour changes.

Minimal agent module:

```python
"""Example Agent — one-line purpose."""
from __future__ import annotations
from typing import Any
from sqlalchemy.orm import Session

from app.agents.base import AgentInputError, AgentResult, require_product
from app.services import some_service


def run(db: Session, *, product_id: int, **_: Any) -> AgentResult:
    product = require_product(db, product_id)          # 404 AgentInputError when missing
    result = some_service.compute(db, product)          # deterministic computation
    return AgentResult(
        output=result,
        sources=result.get("sources", []),
        summary=f"Concise factual summary for {product.hs_code}.",
    )
```

## 4. Orchestration flow

```
START → product_discovery → market_intelligence → demand_forecasting →
trade_intelligence → competitor_analysis → supplier_evaluation →
profitability_analysis → localized_marketing → research_assistant (service) →
synthesize → END
```

- State is a `TypedDict` (`ReportState`) carrying the request, the product, each section, `agent_runs`, recommendations, assumptions, limitations and sources.
- Downstream nodes read earlier results (e.g. the target market is the rank-1 market unless `target_market` is supplied); when a prerequisite is missing a node is recorded as `skipped` with a reason.
- `synthesize` builds the executive summary, prioritized recommendations with `basis`, assumptions, limitations and the deduplicated source list, then appends the orchestrator run entry.
- See `ARCHITECTURE.md` §3 and §6 for the end-to-end request flow.

## 5. Team development conventions

- **Branches:** `main` is the integration branch; feature work uses branches such as `feat/frontend`, merged after review and tests. `API_CONTRACT.md` is the source of truth for the HTTP interface.
- **Contract before code:** change the contract and both sides (backend + frontend API client) together.
- **Definitions of done:** implementation + tests (pytest / Vitest / Playwright) + documentation updates (`TASKS.md`, `PROGRESS.md`, `CHANGELOG.md`, `DECISIONS.md`) + a descriptive commit.
- **CI:** `.github/workflows/ci.yml` runs the backend pytest suite and the frontend tests + production build on every push and pull request to `main`.
- **No secrets in Git:** `.env` files, API keys and passwords stay out of the repository; LLM keys are read only from environment variables.
- **Offline-first:** every feature must work without any paid AI API key (`DEEPSEEK_API_KEY` empty ⇒ deterministic offline mode).
