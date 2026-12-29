# GlobalPilot AI — System Architecture

GlobalPilot AI (智航跨境) is an intelligent cross-border e-commerce decision-support platform for SMEs and online sellers. It combines open trade statistics, macroeconomic indicators, trained machine-learning forecasting models and eight specialized AI application agents under one orchestrator, exposed through a FastAPI backend and a Next.js business-intelligence frontend.

## 1. High-level architecture

```
                         ┌──────────────────────────────────────────────────────┐
                         │                Next.js frontend                      │
                         │  App Router · TypeScript · Tailwind · ECharts        │
                         │  Dashboard · Products · Markets · Forecast ·         │
                         │  Competitors · Suppliers · Profitability ·           │
                         │  Marketing Studio · Assistant · Reports · Admin      │
                         └───────────────────────────┬──────────────────────────┘
                                                     │ HTTPS / JSON (JWT Bearer)
                         ┌───────────────────────────▼──────────────────────────┐
                         │                FastAPI backend                       │
                         │  /api/v1 routers · auth · rate limit · validation    │
                         ├──────────────────────────────────────────────────────┤
                         │            Central AI Orchestrator (LangGraph)       │
                         │   ┌───────────────┬────────────────┬──────────────┐  │
                         │   │ Product       │ Market         │ Demand       │  │
                         │   │ Discovery     │ Intelligence   │ Forecasting  │  │
                         │   ├───────────────┼────────────────┼──────────────┤  │
                         │   │ Competitor    │ Supplier       │ Profitability│  │
                         │   │ Analysis      │ Evaluation     │ Analysis     │  │
                         │   ├───────────────┼────────────────┼──────────────┤  │
                         │   │ Localized     │ Trade          │ Report /     │  │
                         │   │ Marketing     │ Intelligence   │ PDF writer   │  │
                         │   └───────────────┴────────────────┴──────────────┘  │
                         ├──────────────────────────────────────────────────────┤
                         │ Deterministic services: scoring · forecasting ·      │
                         │ profitability · FX · evidence & citations            │
                         │ Optional LLM client (DeepSeek-compatible, cached)    │
                         ├──────────────────────────────────────────────────────┤
                         │ SQLAlchemy 2.0 models · Alembic migrations           │
                         │ (PostgreSQL in Docker, SQLite for local dev/tests)   │
                         └───────────────────────────┬──────────────────────────┘
                                                     │
      ┌──────────────────────┬───────────────────────┼────────────────────────┐
      │ UN Comtrade          │ World Bank Indicators │ Frankfurter (ECB FX)   │
      │ (HS4 annual imports, │ (GDP, GDP/capita,     │ (daily reference       │
      │  2015–2025, 40        │  inflation, openness, │  rates, cached)        │
      │  reporters)          │  internet, population)│                        │
      └──────────────────────┴───────────────────────┴────────────────────────┘
```

## 2. Repository layout

```
GlobalPilot AI/
├── backend/                     # FastAPI backend, data pipeline, ML, runtime agents
│   ├── app/
│   │   ├── main.py              # FastAPI app, CORS, rate limit, router mounting
│   │   ├── core/                # settings, security (JWT/bcrypt), rate limiter, deps
│   │   ├── db/                  # SQLAlchemy engine/session/Base
│   │   ├── models/              # ORM models (13+ tables)
│   │   ├── schemas/             # Pydantic request/response contracts
│   │   ├── api/v1/              # routers per domain
│   │   ├── services/            # deterministic business logic (scoring, FX, profit, PDF)
│   │   ├── agents/              # 8 agents + LangGraph orchestrator + LLM client
│   │   └── ml/                  # runtime forecasting, artifact loading
│   ├── scripts/                 # data acquisition, preprocessing, training, seeding
│   ├── data/processed/          # cleaned, redistributable datasets (committed)
│   ├── ml/artifacts/            # trained model artifacts + evaluation JSON (committed)
│   ├── alembic/                 # migrations
│   └── tests/                   # pytest unit + integration tests
├── frontend/                    # Next.js application
│   ├── src/app/                 # Next.js App Router pages
│   ├── src/components/          # layout, charts, tables, forms, UI primitives
│   ├── src/lib/                 # typed API client, i18n, formatters, auth store
│   ├── public/geo/              # Natural Earth world GeoJSON (base asset)
│   └── tests/                   # Vitest + Playwright
├── docs/                        # supporting documentation
├── docker-compose.yml           # postgres + backend + frontend
├── API_CONTRACT.md              # shared contract (source of truth)
└── *.md                         # README, AGENTS, REQUIREMENTS, ARCHITECTURE, TASKS, PROGRESS, DECISIONS
```

## 3. Request flow (example: comprehensive business intelligence report)

1. Frontend sends `POST /api/v1/agents/report` with product, optional markets, pricing assumptions and language.
2. FastAPI validates the payload with Pydantic and passes it to the orchestrator.
3. The LangGraph `StateGraph` runs nodes in order: `product_discovery → market_intelligence → demand_forecasting → trade_intelligence → competitor_analysis → supplier_evaluation → profitability_analysis → localized_marketing → research_assistant → synthesize`.
4. Each node is a deterministic Python service with typed input/output schemas, its own error handling, data-source references and a persisted `agent_executions` audit row. Any LLM use (marketing, assistant) is optional, cached and falls back to offline mode.
5. The synthesizer adds executive summary, prioritized recommendations, assumptions, limitations and source list.
6. When the caller is authenticated the report JSON is stored in `ai_reports`; `GET /reports/{id}/pdf` renders a ReportLab PDF with matplotlib charts.
7. The frontend renders the sections and offers the PDF download.

## 4. Data layer

- **Sources**: UN Comtrade public preview API (product-level annual import values by HS4, reporters, 2015–2025), World Bank WDI API (macro indicators), Frankfurter/ECB reference rates (FX).
- **Pipeline**: `scripts/download_*.py` → `scripts/build_dataset.py` (validation, cleaning, dedupe, normalization, HS/country mapping, quality report) → CSVs in `data/processed/` → `scripts/seed.py` (idempotent upsert into the DB, data-source registry) → optional admin refresh endpoints.
- **Caching**: raw API responses under `data/raw/` with retrieval timestamps; runtime memory cache for expensive aggregations and LLM responses cached in `ai_cache`.
- **Attribution**: every statistical API response includes `sources` with organization, URL, license and (where applicable) retrieval time.

## 5. ML layer

- Panel of annual import values `(product, market, year)` 2015–2025.
- Candidate models: naive, seasonal naive (lag 2), moving average (3), linear trend, XGBoost on pooled lag/growth features.
- Chronological splits: train ≤ 2021, validation 2022–2023, test 2024–2025; one-step-ahead, no target leakage; features for year *t* use only values ≤ *t−1*.
- Metrics: MAE, RMSE, WAPE. Model selection on validation WAPE, final test reported once.
- Artifacts: `xgb_val`, `xgb_test`, `xgb_full` models, `evaluation_report.json`, per-series predictions, residual quantiles for uncertainty intervals, feature importance. Runtime service loads artifacts fully offline.

## 6. AI orchestration layer

- **LangGraph** `StateGraph` with a typed state (`ReportState`), a node per specialized agent and conditional error capture per node (an agent failure marks the run `failed`/`skipped` and the report `partial` rather than crashing the request).
- **Eight specialized agents** (keys): `product_discovery`, `market_intelligence`, `demand_forecasting`, `competitor_analysis`, `supplier_evaluation`, `profitability_analysis`, `localized_marketing`, `trade_intelligence`. Each is a package module exposing `run(payload, context) -> result` with Pydantic validation, deterministic core computations and source references.
- **LLM usage is optional**: only `localized_marketing` and the `research_assistant` can call an OpenAI-compatible DeepSeek endpoint; everything else is arithmetic/statistics in Python (token-efficient and reproducible). Responses are cached by prompt hash in `ai_cache`. Without `DEEPSEEK_API_KEY` the platform runs fully in offline demo mode.

## 7. Security

- Bcrypt password hashing; JWT HS256 access tokens (PyJWT); role-based access (`user` / `admin`).
- Ownership checks on every user-scoped resource (projects, reports, competitor/supplier rows, scenarios).
- Pydantic validation on all inputs, bounded file uploads (CSV only, 2 MB / 500 rows), safe error messages.
- Rate limiting middleware (per-IP sliding window), CORS allow-list, secrets only via environment variables (never stored/returned).

## 8. Deployment

- `docker-compose.yml`: `db` (Postgres 16), `backend` (FastAPI + uvicorn, runs Alembic migrations and seed on start), `frontend` (Next.js production build).
- Local development without Docker: Python venv + SQLite (`DATABASE_URL=sqlite:///./data/globalpilot.db`) and `npm run dev`.

## 9. Architecture decisions

See `DECISIONS.md` for the decision log (data sources, model choice, offline mode, SQLite fallback, scoring formulas, demo datasets, etc.).
