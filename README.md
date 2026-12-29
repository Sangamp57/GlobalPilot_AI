# GlobalPilot AI (智航跨境)

**Discover Products. Analyze Markets. Trade Smarter.**

**Team Newton · Yunnan University · National University E-commerce Innovation Competition (三创赛)**

GlobalPilot AI is an intelligent cross-border e-commerce decision-support platform for SMEs and online sellers. It turns open international trade statistics, macroeconomic indicators and daily reference exchange rates into explainable product and market opportunity scores, trained machine-learning demand forecasts, supplier and competitor analyses, unit economics and localized marketing copy — coordinated by **eight specialized AI agents** under a **LangGraph orchestrator** that produces a complete business-intelligence report with PDF export.

The platform is bilingual (English / 简体中文), supports light and dark themes, runs entirely **offline without any paid AI API**, and allows an optional DeepSeek-compatible LLM for marketing copy and the research assistant.

| Item | Value |
| --- | --- |
| Backend tests | 62 passed (pytest, real Alembic migration + seed) |
| Frontend tests | 58 passed (Vitest) · production build ✓ |
| End-to-end browser tests | 18/18 Playwright steps passed against the running stack |
| GitHub Actions CI | Both jobs green (backend pytest, frontend tests + build) |
| Forecast model | XGBoost — validation WAPE **12.79 %**, held-out test WAPE **13.85 %** (naive baseline: 13.06 % / 14.59 %) |
| Data | 8 720 annual import observations · 20 HS4 products · 40 markets · 2015–2025 · 5 669 World Bank observations · 32 FX rates |

---

## 1. Introduction

Cross-border e-commerce decisions — which product to sell, which country to enter, how large demand will be, whether unit economics work, which supplier to trust, how to write a foreign-language listing — usually require analysts, expensive market-research subscriptions or data-science teams. GlobalPilot AI packages these capabilities into one transparent workspace:

- **Open data only:** UN Comtrade public preview API, World Bank WDI API v2, Frankfurter (ECB reference rates) with ExchangeRate-API open-access fallback, Natural Earth map geometry. No scraping, no unauthorized sources.
- **Real machine learning:** a pooled XGBoost model trained on genuine historical trade data, compared against four baselines with chronological splits (no leakage) and honest held-out metrics.
- **Deterministic core:** scoring, forecasting, profitability, competitor and supplier analysis are pure Python computations — the LLM is optional and never asked to do arithmetic.
- **No fabricated facts:** tariffs and legal requirements are never invented (only official lookup portals are linked); demo supplier/competitor datasets are fictional and labeled `demo_sample` everywhere.

## 2. Problem statement and objectives

**Problem.** SMEs and student sellers in Yunnan and across China face a data gap when going cross-border: public trade statistics exist but are technical and fragmented; commercial intelligence tools are costly; general-purpose chatbots hallucinate numbers and cannot be audited.

**Objectives**

1. Turn legitimate open trade and macro data into explainable product and market opportunity scores with adjustable weights.
2. Train and honestly evaluate a real forecasting model for import demand (a trade-based demand proxy).
3. Provide deterministic financial, supplier and competitor analysis where every number traces to data or explicit user assumptions.
4. Coordinate eight specialized agents through a central orchestrator into a complete business-intelligence report and PDF.
5. Work fully offline for demonstrations; optional LLM enhancement with caching and safe fallback.
6. Be bilingual, responsive and usable by non-technical sellers.

## 3. Implemented features

| Module | What works (verified end-to-end) |
| --- | --- |
| **Dashboard** | KPI cards, interactive ECharts world map (opportunity scores, country detail panel), market ranking, global demand trend, top product opportunities, live agent activity feed, research-project workspace (create/delete projects) |
| **Product Discovery** | Search by name/HS code (EN/ZH), category filter, ranked product opportunities with transparent size/growth/momentum/market breakdown, product comparison, jump to market/forecast analysis |
| **Market Intelligence** | Compare up to 40 markets for any product with six adjustable weights, normalized 0–100 scores, grades, component explanations, radar/breakdown charts, score map, excluded-country reasons, country profile panel |
| **Demand Forecasting** | XGBoost + four baselines, 1–5 year horizon, history + forecast chart with 90 % uncertainty band, held-out MAE/RMSE/WAPE, backtest actual-vs-predicted table, model comparison, feature importance, global evaluation report, CSV export |
| **Competitor Analysis** *(auth)* | CRUD records, CSV import/export with row-level validation, price statistics, price bands, positioning, value score, deterministic opportunities, evidence, demo-sample labeling |
| **Supplier Evaluation** *(auth)* | CRUD records, CSV import/export, adjustable weights (price, delivery, reliability, quality), ranked grades, component breakdown, verification flags, evidence |
| **Profitability** | Per-unit landed cost, duty, platform/payment fees, marketing, profit, margin, ROI, break-even price; editable assumptions incl. FX; scenario comparison (2–6 scenarios); saved scenarios *(auth)*; verified vs estimated classification and warnings |
| **Marketing Studio** | Localized listing titles, bullet points, descriptions, SEO keywords, ad headlines/descriptions, campaign ideas and hashtags in **English, 简体中文, Español, Français, Deutsch, العربية**; channels (marketplace/social/search/email); tones; offline templates + optional LLM enhancement |
| **AI Research Assistant** | Grounded answers for market, forecast, profitability, supplier, competitor, HS-code, product and marketing questions with citations, evidence, suggestions and limitations; computes profit from numbers in the question; refuses to invent tariffs/legal rules; optional LLM rephrasing |
| **Reports** *(auth)* | Central orchestrator run (8 agents + synthesizer), executive summary, market analysis, forecast, trade intelligence, competitor/supplier/profitability/marketing sections, optional research answer, prioritized recommendations with basis, assumptions, limitations, data sources, agent execution trace, saved reports, professional PDF export, delete |
| **Administration** *(admin)* | Platform statistics, data-source registry with live refresh (worldbank/fx synchronous, comtrade background), user management (activate/deactivate, role), model artifacts, LLM configuration and non-secret settings; API keys are never stored or returned |
| **Accounts** | Registration, login, bcrypt password hashing, JWT (HS256), profile & password change, locale preference, role-based access, ownership checks |
| **Platform** | English/中文 i18n, light/dark themes, responsive desktop/mobile layouts, loading skeletons, empty/error states with retry, rate limiting, input validation, CORS allow-list |

## 4. System architecture

```
┌──────────────────────────────────────────────────────────────────────────────┐
│  Next.js 16 frontend (App Router · TypeScript · Tailwind v4 · ECharts 6)     │
│  Landing · Login/Register · Dashboard · Products · Markets · Forecast ·      │
│  Competitors · Suppliers · Profitability · Marketing Studio · AI Assistant · │
│  Reports · Profile · Admin          i18n EN/中文 · light/dark · responsive    │
└───────────────────────────────────┬──────────────────────────────────────────┘
                                    │  HTTPS / JSON (JWT Bearer)  ·  /api/v1
┌───────────────────────────────────▼──────────────────────────────────────────┐
│  FastAPI backend (Python 3.13+ · SQLAlchemy 2.1 · Pydantic 2 · uvicorn)      │
│  auth · rate limiting · validation · ownership checks · 15 routers           │
├──────────────────────────────────────────────────────────────────────────────┤
│  Central AI Orchestrator — LangGraph StateGraph                              │
│  1 Product Discovery → 2 Market Intelligence → 3 Demand Forecasting →        │
│  4 Trade Intelligence → 5 Competitor Analysis → 6 Supplier Evaluation →      │
│  7 Profitability Analysis → 8 Localized Marketing → Research Assistant →     │
│  Synthesize (summary · prioritized recommendations · assumptions · sources)  │
├──────────────────────────────────────────────────────────────────────────────┤
│  Deterministic services: scoring · forecasting runtime · profitability ·     │
│  competitor · supplier · marketing templates · assistant · PDF (ReportLab)   │
│  Optional LLM client (DeepSeek-compatible, DB response cache, offline first) │
├──────────────────────────────────────────────────────────────────────────────┤
│  SQLAlchemy models (18 tables) · Alembic migrations · PostgreSQL / SQLite    │
└───────────────────────────────────┬──────────────────────────────────────────┘
                                    │
       ┌────────────────────────────┼─────────────────────────────┐
       ▼                            ▼                             ▼
  UN Comtrade                 World Bank WDI                Frankfurter (ECB)
  annual imports, HS4,        GDP, GDP/capita, inflation,   + ExchangeRate-API
  reporters, 2015–2025        openness, internet, etc.      reference FX (32)
```

### Repository layout

```
GlobalPilot AI/
├── backend/
│   ├── app/
│   │   ├── main.py                 # FastAPI app, CORS, rate limit, /health
│   │   ├── core/                   # settings, security (bcrypt/JWT), rate limiter, deps
│   │   ├── db/session.py           # engine, session, Base (SQLite + PostgreSQL)
│   │   ├── models/models.py        # 18 ORM tables with constraints & indexes
│   │   ├── schemas/api.py          # Pydantic request schemas
│   │   ├── api/v1/                 # 15 routers (auth, projects, products, markets, …)
│   │   ├── services/               # scoring, forecasting, profitability, competitor,
│   │   │                           # supplier, marketing, assistant, llm, pdf, fx, cache
│   │   ├── agents/                 # 8 specialist agents + LangGraph orchestrator + registry
│   │   └── ml/train.py             # feature engineering, training, evaluation, charts
│   ├── alembic/                    # initial migration (SQLite + PostgreSQL verified)
│   ├── scripts/
│   │   ├── data/                   # catalog, download_comtrade/worldbank/fx, build_dataset
│   │   ├── train_forecast.py       # retrain models & regenerate artefacts
│   │   └── seed.py                 # idempotent database seeding
│   ├── data/processed/             # cleaned datasets (committed)
│   ├── ml/artifacts/               # models (.joblib), evaluation_report.json, charts
│   ├── tests/                      # 61 pytest tests
│   ├── Dockerfile · requirements.txt · requirements.lock.txt
├── frontend/
│   ├── src/app/                    # 15 pages (App Router)
│   ├── src/components/             # shell, charts (ECharts), reports, ui kit, guards
│   ├── src/lib/                    # typed API client, types, i18n, format, hooks
│   ├── src/lib/__tests__/          # 58 Vitest tests
│   ├── public/geo/world-countries.geojson
│   ├── Dockerfile · package.json · vitest.config.mts
├── e2e/                            # Playwright browser verification (18 steps)
├── docs/                           # screenshots, USER_GUIDE, DESIGN_SYSTEM, DATA_SOURCES,
│                                   # MODEL_EVALUATION, COMPETITION_DEMO, TEST_REPORT
├── .github/workflows/ci.yml        # GitHub Actions CI
├── docker-compose.yml              # PostgreSQL 16 + backend + frontend
├── API_CONTRACT.md · ARCHITECTURE.md · REQUIREMENTS.md · AGENTS.md
├── TASKS.md · PROGRESS.md · DECISIONS.md · CHANGELOG.md · CONTRIBUTING.md
└── .env.example
```

For deeper detail see `ARCHITECTURE.md`, `API_CONTRACT.md` (source of truth for the API), `docs/DATA_SOURCES.md` and `docs/MODEL_EVALUATION.md`.

## 5. AI agent workflow

```
POST /api/v1/agents/report
        │
        ▼
┌─────────────────────── LangGraph StateGraph (ReportState) ───────────────────────┐
│ product_discovery → market_intelligence → demand_forecasting → trade_intelligence │
│ → competitor_analysis → supplier_evaluation → profitability_analysis →            │
│ localized_marketing → research_assistant (service) → synthesize → END             │
└──────────────────────────────────────────────────────────────────────────────────┘
```

| # | Agent (key) | Core computation | Data sources | LLM? |
| --- | --- | --- | --- | --- |
| 1 | **Product Discovery** (`product_discovery`) | Weighted opportunity score: import size 30 %, CAGR 30 %, YoY momentum 20 %, average market score 20 % (adjustable) | UN Comtrade, World Bank | No |
| 2 | **Market Intelligence** (`market_intelligence`) | Six normalized components (market size, growth, momentum, economic strength, openness, stability) with adjustable weights, grades, explanations, exclusions | UN Comtrade, World Bank | No |
| 3 | **Demand Forecasting** (`demand_forecasting`) | XGBoost / naive / seasonal naive / moving average / log-linear trend; backtests, 90 % intervals, metrics, limitations | UN Comtrade, trained artefacts | No |
| 4 | **Trade Intelligence** (`trade_intelligence`) | Import flows and shares, HS4 mapping, official tariff lookup portals, data-derived constraints (never invented tariffs) | UN Comtrade, World Bank, official portals (links only) | No |
| 5 | **Competitor Analysis** (`competitor_analysis`) | Price statistics, bands, price index, value score, deterministic opportunities and disclaimers | User records + labeled `demo_sample` data; FX | No |
| 6 | **Supplier Evaluation** (`supplier_evaluation`) | Weighted scores: price 30 %, delivery 20 %, reliability 30 %, quality 20 % (adjustable), grades, flags | User records + labeled `demo_sample` data; FX | No |
| 7 | **Profitability Analysis** (`profitability_analysis`) | Deterministic landed cost, duty, fees, profit, margin, ROI, break-even; scenario comparison | User assumptions + FX | No |
| 8 | **Localized Marketing** (`localized_marketing`) | Listing, SEO, ads, campaigns, hashtags in 6 languages, 4 channels, 3 tones | Product catalog, user features | Optional (cached) |
| — | **Central Orchestrator** (`orchestrator`) | LangGraph execution, per-agent timing/status/error isolation, executive summary, prioritized recommendations, assumptions, limitations, source list | All of the above | Optional via assistant |
| — | **AI Research Assistant** (service) | Grounded intent detection and deterministic answers with citations and evidence; optional LLM rephrasing with strict grounding | Platform data + user context | Optional (cached) |

Each agent has a typed input/output contract (`API_CONTRACT.md`), validation, error isolation (a failed agent marks the report `partial` instead of crashing), data-source references and an execution audit row (`agent_executions`). `GET /api/v1/agents` exposes the full registry; `POST /api/v1/agents/run` runs any agent individually.

**Offline-first AI.** With no `DEEPSEEK_API_KEY`, `demo_mode` is `true` and every feature works deterministically: six-language marketing templates, grounded research assistant, all scoring/forecasting/report/PDF functions. When a key is configured (and `LLM_ENABLED=true`, toggled in Admin → Settings), marketing copy and assistant answers can be enhanced through an OpenAI-compatible DeepSeek endpoint; responses are cached in `ai_cache` and any failure falls back to offline output with a note.

## 6. Technology stack

| Layer | Technologies (pinned, verified) |
| --- | --- |
| Frontend | Next.js 16.5.3 (App Router), React 19.3.1, TypeScript 5 (strict), Tailwind CSS 4.3.3, Apache ECharts 6.1, lucide-react, Vitest 5 + Testing Library + jsdom |
| Backend | Python 3.13+ (verified locally on 3.15.2 and in Docker `python:3.13-slim`), FastAPI 0.170.2, uvicorn 0.58.0, Pydantic 2.14.4, SQLAlchemy 2.1.10, Alembic 1.20.1, bcrypt 5.1.0, PyJWT 2.15.1, python-multipart |
| AI orchestration | LangGraph 1.3.6 (StateGraph), optional DeepSeek-compatible chat-completions client (httpx) with DB response cache |
| Machine learning | scikit-learn 1.10.0, XGBoost 3.5.0, pandas 3.1.2, NumPy 2.6.0, joblib 1.6.0 |
| Reporting | ReportLab 5.2.0, matplotlib 3.11.2 (PNG charts embedded in PDF; STSong-Light CID font for Chinese text) |
| Data sources | UN Comtrade public preview API, World Bank Indicators API v2, Frankfurter (ECB reference rates) + ExchangeRate-API open access, Natural Earth 1:110m GeoJSON |
| Database | PostgreSQL 16 (Docker Compose, psycopg 3.3.11) and SQLite (default local development / tests) |
| Deployment | Docker, Docker Compose, GitHub Actions CI |
| Testing | pytest 9.2.0 + FastAPI TestClient/httpx (61 tests), Vitest (58 tests), Playwright with installed Chrome (18 E2E steps) |

Exact pins: `backend/requirements.txt` (direct dependencies) and `backend/requirements.lock.txt` (full freeze). Frontend: `frontend/package-lock.json`.

## 7. Application screenshots

All screenshots below were captured from the running application by the Playwright end-to-end suite (`e2e/run-e2e.mjs`) against the real backend — none are mock-ups.

### Landing & authentication

| Landing | Login with demo quick-fill |
| --- | --- |
| ![Landing page](docs/screenshots/01-landing.png) | ![Login](docs/screenshots/01b-login.png) |

### Dashboard

| Dashboard (light) | Dashboard (中文, dark) |
| --- | --- |
| ![Dashboard](docs/screenshots/02-dashboard.png) | ![Dashboard ZH dark](docs/screenshots/03-dashboard-zh-dark.png) |

| Workspace: projects & saved reports | Lower dashboard: trends, opportunities, agent activity |
| --- | --- |
| ![Workspace](docs/screenshots/02c-dashboard-workspace.png) | ![Dashboard lower](docs/screenshots/02b-dashboard-lower.png) |

### Product discovery & market intelligence

| Product Discovery | Market Intelligence |
| --- | --- |
| ![Products](docs/screenshots/04-products.png) | ![Markets](docs/screenshots/05-markets.png) |

![Market breakdown](docs/screenshots/05b-markets-breakdown.png)

### Demand forecasting

| Forecast result | Global model evaluation |
| --- | --- |
| ![Forecast](docs/screenshots/06-forecast.png) | ![Forecast evaluation](docs/screenshots/06b-forecast-evaluation.png) |

### Competitors & suppliers

| Competitor analysis | Add competitor form | Supplier evaluation |
| --- | --- | --- |
| ![Competitors](docs/screenshots/07-competitors.png) | ![Competitor form](docs/screenshots/07b-competitors-form.png) | ![Suppliers](docs/screenshots/08-suppliers.png) |

### Profitability, marketing & assistant

| Profitability calculator | Scenario comparison |
| --- | --- |
| ![Profitability](docs/screenshots/09-profitability.png) | ![Scenario comparison](docs/screenshots/09b-profitability-compare.png) |

| Marketing Studio (中文 offline) | AI Research Assistant with citations |
| --- | --- |
| ![Marketing](docs/screenshots/10-marketing.png) | ![Assistant](docs/screenshots/11-assistant.png) |

### Reports, profile & administration

| Decision report | Agent execution trace |
| --- | --- |
| ![Report](docs/screenshots/12-reports.png) | ![Agent trace](docs/screenshots/12b-report-runs.png) |

| Admin overview | Data sources | Settings & model artefacts |
| --- | --- | --- |
| ![Admin](docs/screenshots/14-admin.png) | ![Admin sources](docs/screenshots/14b-admin-sources.png) | ![Admin settings](docs/screenshots/14d-admin-settings.png) |

### Responsive mobile layout

| Mobile dashboard | Mobile navigation |
| --- | --- |
| ![Mobile dashboard](docs/screenshots/15-mobile-dashboard.png) | ![Mobile menu](docs/screenshots/15b-mobile-menu.png) |

## 8. Installation instructions

### Prerequisites

- **Option A (recommended, full stack in containers):** Docker Desktop / Docker Engine with Compose v2.
- **Option B (local development):** Python 3.13+ (3.15.2 verified), Node.js 22+ (26.13 verified locally), npm.

### Option A — Docker Compose

```bash
git clone https://github.com/Sangamp57/GlobalPilot_AI.git
cd GlobalPilot_AI
cp .env.example .env          # optional: edit SECRET_KEY, passwords, or DEEPSEEK_API_KEY
docker compose up -d --build
```

| Service | URL |
| --- | --- |
| Frontend | http://localhost:3000 |
| Backend API + Swagger UI | http://localhost:8000/docs |
| Health check | http://localhost:8000/health |
| PostgreSQL | localhost:5432 (user/password/db: `globalpilot` by default) |

The backend container applies Alembic migrations, runs the idempotent seed (reference data, demo accounts, labeled demo datasets, ML registry) and starts uvicorn on first boot.

### Option B — Local development

```bash
# 1) Backend  (http://localhost:8000)
cd backend
python -m venv .venv
# Windows: .venv\Scripts\activate     Linux/macOS: source .venv/bin/activate
pip install -r requirements.txt
alembic upgrade head
python scripts/seed.py
uvicorn app.main:app --port 8000

# 2) Frontend (http://localhost:3000) — in a second terminal
cd frontend
cp .env.example .env.local     # NEXT_PUBLIC_API_URL=http://localhost:8000/api/v1
npm install
npm run dev
```

Seeded demo accounts (also one-click fill buttons on the login page):

| Role | Email | Password |
| --- | --- | --- |
| Standard seller | `demo@globalpilot.ai` | `Demo1234!` |
| Administrator | `admin@globalpilot.ai` | `Admin1234!` |

> Change these values in `.env` for any non-demo deployment.

## 9. Environment configuration

Copy `.env.example` (repository root) to `.env`. Defaults work out of the box for the offline demo.

| Variable | Default | Purpose |
| --- | --- | --- |
| `APP_ENV`, `APP_VERSION` | `development`, `1.0.0` | Runtime metadata |
| `CORS_ORIGINS` | `http://localhost:3000,http://127.0.0.1:3000` | Allowed browser origins |
| `SECRET_KEY` | dev placeholder | JWT signing secret — **replace in production** (`python -c "import secrets; print(secrets.token_urlsafe(48))"`) |
| `ACCESS_TOKEN_EXPIRE_MINUTES` | `720` | Access-token lifetime |
| `RATE_LIMIT_ENABLED`, `TRUST_PROXY_HEADERS` | `true`, `false` | Per-IP sliding-window limits; only trust `X-Forwarded-For` behind your own proxy |
| `ADMIN_EMAIL/PASSWORD`, `DEMO_EMAIL/PASSWORD` | see `.env.example` | Bootstrap accounts created by `seed.py` |
| `DATABASE_URL` | SQLite at `backend/data/globalpilot.db` | Set `postgresql+psycopg://user:pass@host:5432/db` for PostgreSQL (Compose does this automatically) |
| `DEEPSEEK_API_KEY` | empty | Optional LLM key; empty ⇒ offline demo mode |
| `DEEPSEEK_BASE_URL`, `DEEPSEEK_MODEL` | `https://api.deepseek.com`, `deepseek-chat` | OpenAI-compatible endpoint and model |
| `LLM_ENABLED`, `LLM_TIMEOUT_SECONDS`, `LLM_MAX_TOKENS` | `false`, `45`, `1200` | LLM switches/limits (can also be toggled in Admin → Settings; keys are read only from env) |
| `COMTRADE_BASE_URL`, `WORLDBANK_BASE_URL`, `FX_BASE_URL` | public endpoints | Upstream data-source bases |
| `NEXT_PUBLIC_API_URL` (frontend) | `http://localhost:8000/api/v1` | Backend base URL inlined into the frontend build |

## 10. Database configuration

- **Schema:** 18 tables — `users`, `projects`, `products`, `countries`, `trade_statistics`, `country_indicators`, `fx_rates`, `suppliers`, `competitors`, `market_scores`, `forecast_results`, `profitability_scenarios`, `ai_reports`, `agent_executions`, `data_sources`, `ai_cache`, `app_settings`, `ml_models` — with foreign keys, check constraints, unique constraints and indexes (see `backend/app/models/models.py`).
- **Migrations:** `backend/alembic/versions/0001_initial_schema.py` (generated with autogenerate, verified with `alembic upgrade head`, `alembic downgrade base`, `alembic check` on SQLite and on PostgreSQL 16).
- **PostgreSQL (Docker Compose):** `docker compose up` starts `postgres:16-alpine` with database/user/password `globalpilot` (override through `POSTGRES_*` variables) and volume `pgdata`; the backend connects with `postgresql+psycopg://…` and runs migrations + seed automatically.
- **SQLite (default local):** zero-setup file `backend/data/globalpilot.db`; same ORM models and Alembic migration. Used by the pytest suite (fresh database per run).
- **Seeding:** `python scripts/seed.py` is idempotent (verified by running twice against PostgreSQL): reference data, FX, data-source registry, demo accounts, labeled demo suppliers/competitors (4 per product), ML model registry and baseline market scores.
- **Privacy:** users only see their own projects, reports, saved scenarios, competitor/supplier records (plus `demo_sample` rows); admins can read all reports; passwords are stored only as bcrypt hashes; API keys never enter the database.

## 11. Dataset download instructions

Processed datasets are committed under `backend/data/processed/`, so the app is reproducible without network access. To refresh from the original sources:

```bash
cd backend
python scripts/data/download_comtrade.py   # 22 throttled requests (2 batches × 11 years), cached & resumable
python scripts/data/download_worldbank.py  # 13 indicators × 40 economies, 2 requests
python scripts/data/download_fx.py         # ECB rates + fallback for non-ECB currencies
python scripts/data/build_dataset.py       # validate, clean, dedupe, normalize → processed CSVs + quality report
python scripts/seed.py                     # load into the database
```

Details, licenses, validation rules and limitations are documented in [`docs/DATA_SOURCES.md`](docs/DATA_SOURCES.md). Administrators can also refresh World Bank/FX synchronously and UN Comtrade in the background from **Admin → Data sources**.

## 12. Machine learning training instructions

```bash
cd backend
python scripts/train_forecast.py    # reads data/processed/trade_statistics.csv, writes ml/artifacts/*
python scripts/seed.py              # registers refreshed model metrics/artefacts in the database
```

The training script (`backend/app/ml/train.py`) builds 14 leakage-safe features per series-year, trains three XGBoost variants (trained ≤ 2021 for validation, ≤ 2023 for test, ≤ 2025 for production), evaluates five models one-step-ahead (naive, seasonal naive lag-2, moving average, log-linear trend, XGBoost), computes MAE/RMSE/WAPE, residual quantiles, feature importance, writes `evaluation_report.json`, three charts and `forecast_artifacts.joblib` (≈ 0.4 MB). No GPU required (runs in ~10 s on CPU).

## 13. Model evaluation results

Chronological splits: train ≤ 2021 · validation 2022–2023 · test 2024–2025. Model selection used validation WAPE only.

| Model | Val MAE (USD) | Val WAPE | Test MAE (USD) | Test RMSE (USD) | Test WAPE |
| --- | ---: | ---: | ---: | ---: | ---: |
| **XGBoost (selected)** | **302,013,700** | **12.791 %** | **364,458,843** | **3,087,958,856** | **13.851 %** |
| Naive (last value) | 308,300,143 | 13.057 % | 383,769,896 | 3,289,250,126 | 14.585 % |
| Moving average (3) | 378,811,158 | 16.044 % | 453,183,075 | 3,713,440,470 | 17.223 % |
| Log-linear trend | 379,130,838 | 16.057 % | 466,150,590 | 3,321,261,450 | 17.716 % |
| Seasonal naive (lag 2) | 478,530,235 | 20.267 % | 507,992,262 | 4,207,696,484 | 19.307 % |

Evaluated on 1 600 validation and 1 520 test series-years (800 series; ARE and VNM have no 2024–2025 reporting). XGBoost hyperparameters and its 0.4 log-growth shrinkage were chosen on validation WAPE only. Full methodology, feature importance, residual quantiles (90 % intervals) and limitations: [`docs/MODEL_EVALUATION.md`](docs/MODEL_EVALUATION.md). Import statistics are a **trade-based demand proxy**, not direct consumer sales.

## 14. Application startup commands

| Task | Command |
| --- | --- |
| Full stack (containers) | `docker compose up -d --build` → UI http://localhost:3000, API http://localhost:8000/docs |
| Backend only | `cd backend && uvicorn app.main:app --port 8000` |
| Frontend dev | `cd frontend && npm run dev` |
| Frontend production | `cd frontend && npm run build && npm run start` |
| Migrations | `cd backend && alembic upgrade head` |
| Seed database | `cd backend && python scripts/seed.py` |
| Retrain models | `cd backend && python scripts/train_forecast.py` |
| Stop containers | `docker compose down` (add `-v` to reset the database volume) |

## 15. Usage examples

**Core workflow (5 minutes, no login required):** Dashboard → Products (search `phone` or HS `8517`) → Markets (Run scoring, adjust weights) → Forecast (Run forecast; Download CSV) → Profitability (Calculate; add scenarios; Compare scenarios) → Marketing Studio (choose 简体中文, add features, Generate copy) → AI Assistant (ask *"Which markets are best for HS 8517?"*) .

**Full business-intelligence report (login as demo user):** Reports → select HS 8517 → add research question *"Which market should we prioritize and why?"* → open **Advanced options** → tick **Include profitability assumptions** → **Generate report** → review executive summary, market analysis chart, forecast, trade intelligence, competitors, suppliers, profitability, marketing, recommendations and the **Agent execution trace** → **Download PDF** (professional multi-page PDF with charts, sources, assumptions and limitations).

**Profitability via the assistant:** ask *"cost 100 yuan, selling price 40 USD, shipping 3, duty 10%, platform fee 10%"* — the assistant computes landed cost, profit, margin and break-even from those numbers and cites its formulas.

**Manage data & users (admin@globalpilot.ai):** Admin → Overview / Data sources (refresh FX or World Bank live; Comtrade refresh runs in the background) / Users (activate, deactivate, change role) / Settings (LLM switch, model, temperature, model artefacts).

More step-by-step instructions: [`docs/USER_GUIDE.md`](docs/USER_GUIDE.md). A 10-minute competition script with judges' Q&A: [`docs/COMPETITION_DEMO.md`](docs/COMPETITION_DEMO.md).

## 16. Project directory structure

See the tree in section 4. `backend/**` contains the FastAPI application, data pipeline, ML training/evaluation, runtime agents and tests; `frontend/**` contains the Next.js application, components and Vitest tests plus the user guide (`docs/USER_GUIDE.md`) and design system (`docs/DESIGN_SYSTEM.md`); `e2e/**` holds the Playwright browser verification suite, `docs/screenshots/**` the screenshots captured from the running app, and the root documents describe architecture, contract, requirements, data sources, model evaluation, testing and the competition demo.

## 17. Testing instructions

```bash
# Backend: 62 unit + integration tests (runs real Alembic migration + seed on a fresh SQLite DB)
cd backend && .venv/Scripts/python -m pytest -q        # Linux/macOS: .venv/bin/python -m pytest -q

# Frontend: 58 Vitest unit tests, typecheck, lint, production build
cd frontend && npm test && npm run typecheck && npm run lint && npm run build

# End-to-end browser tests (Playwright + installed Chrome) — needs backend :8000 and frontend :3000 running
cd e2e && npm install && npm test
```

Actual results of the latest verification (backend tests, PostgreSQL 16 check, frontend tests/build, 18/18 Playwright steps, Docker build + Compose stack, CI) are recorded in [`docs/TEST_REPORT.md`](docs/TEST_REPORT.md). CI runs both test jobs on every push/PR to `main` (`.github/workflows/ci.yml`).

## 18. Known limitations

- **Demand proxy:** UN Comtrade import statistics are a trade-based demand proxy, not direct consumer sales; annual data only (no monthly seasonality); HS4 aggregation only.
- **Coverage:** 20 tracked HS4 categories and 40 reporting economies; ARE and VNM report through 2023 only and are excluded from the scoring comparison and test metrics.
- **Forecast uncertainty:** multi-step forecasts are recursive; 90 % intervals come from empirical validation residuals widened by √horizon (approximate, not guarantees); XGBoost cannot extrapolate beyond the training range and its growth prediction is shrunk and bounded.
- **Tariffs and legal rules:** not included. GlobalPilot AI never invents tariff rates or legal requirements; it links to official portals (WCO, WTO, EU TARIC, US HTS, China Customs).
- **Competitor/supplier data:** there are no authorized marketplace API credentials, so these modules rely on user-uploaded records plus clearly labeled fictional `demo_sample` datasets (4 suppliers and 4 competitors per product) used to demonstrate the workflow.
- **LLM features:** optional; require a user-supplied DeepSeek-compatible API key. Offline mode covers every feature with deterministic output. LLM calls are not exercised against the live provider in automated tests (the HTTP client is mocked in `tests/test_llm.py`).
- **FX rates:** indicative daily reference snapshot (2026-12-28 at retrieval), not transaction rates; 32 currencies supported.
- **Rate limiting:** in-memory per process (fine for the single-process demo deployment; a multi-worker production setup would need a shared store such as Redis).
- **Docker:** the backend image and Compose stack were built and verified locally with Docker Desktop (see `docs/TEST_REPORT.md`); `docker-compose.yml` maps host ports 3000/8000/5432.
- **Demo credentials** in `.env.example` and the login page are for demonstration and must be changed for real deployments.

## 19. Team information

| | |
| --- | --- |
| **Team** | Newton |
| **University** | Yunnan University (云南大学) |
| **Competition** | National University E-commerce Innovation Competition (三创赛) |
| **Project** | GlobalPilot AI (智航跨境) |
| **Repository** | https://github.com/Sangamp57/GlobalPilot_AI |

GlobalPilot AI is designed and developed by Team Newton at Yunnan University for the National University E-commerce Innovation Competition (三创赛). The team combined open trade-data engineering, machine-learning forecasting, multi-agent orchestration, full-stack web development and UI/UX design into one offline-capable platform; the development record, milestones and design decisions are documented in `CHANGELOG.md`, `TASKS.md`, `PROGRESS.md`, `DECISIONS.md` and the Git history. Contributions and issue reports are welcome under the terms of `CONTRIBUTING.md`.

## 20. References

- United Nations Statistics Division — *UN Comtrade Database* (public preview API), https://comtradeapi.un.org/public/v1/preview
- World Bank — *World Development Indicators* (API v2), https://api.worldbank.org/v2 (CC BY 4.0)
- Frankfurter — ECB daily reference exchange rates, https://api.frankfurter.app ; ExchangeRate-API open access, https://open.er-api.com/v6/latest/USD
- Natural Earth — *Admin 0 – Countries* (1:110m), https://www.naturalearthdata.com (public domain)
- Chen, T. & Guestrin, C. (2016). *XGBoost: A Scalable Tree Boosting System*. KDD '16.
- Hyndman, R.J. & Athanasopoulos, G. *Forecasting: Principles and Practice* (3rd ed.) — forecast evaluation, scaled errors and prediction intervals.
- LangGraph — *Stateful agent orchestration*, https://github.com/langchain-ai/langgraph
- FastAPI, SQLAlchemy, Alembic, Pydantic, ReportLab, matplotlib, scikit-learn, Next.js, Apache ECharts — official documentation.
- World Customs Organization — HS Nomenclature; WTO Tariffs; EU TARIC; US ITC HTS; China Customs — official tariff lookup portals linked in the app (no rates reproduced).
