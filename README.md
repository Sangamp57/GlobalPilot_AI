# GlobalPilot AI (智航跨境)

**Discover Products. Analyze Markets. Trade Smarter.**

GlobalPilot AI is a cross-border e-commerce intelligence platform for SMEs and online sellers. It combines international trade analytics, macroeconomic indicators, reference exchange rates and a trained machine-learning demand-forecasting model with **eight specialized runtime AI agents** coordinated by a **LangGraph orchestrator**. The result is an explainable workspace that covers product discovery, market scoring, demand forecasting, competitor and supplier analysis, unit economics, localized marketing and complete business-intelligence reports with PDF export.

The application is bilingual (English / 简体中文), supports light and dark themes, and works fully offline — no paid AI API is required. An optional DeepSeek-compatible LLM can enhance marketing copy and research answers when an API key is configured.

**Team Newton · Yunnan University · National University E-commerce Innovation Competition (三创赛)**

| | |
| --- | --- |
| Data | 8,720 annual import observations · 20 HS4 products · 40 markets · 2015–2025 · 5,669 World Bank indicator values · 32 FX rates |
| Forecasting | XGBoost selected on validation WAPE **12.79 %**; held-out test WAPE **13.85 %** (naive baseline 13.06 % / 14.59 %) |
| Backend | FastAPI · SQLAlchemy 2 · Alembic · PostgreSQL 16 / SQLite · 17 routers · 18 tables · **62 passing tests** |
| Frontend | Next.js 16 · React 19 · TypeScript · Tailwind CSS v4 · Apache ECharts 6 · **58 passing tests** · 15 pages |
| End-to-end | Playwright browser suite · **18/18 steps passing** against the running stack and the Docker Compose stack |
| CI | GitHub Actions: backend pytest + frontend tests and production build — passing |

---

## 1. Project overview

Cross-border sellers must answer four practical questions: what to sell, where to sell it, whether the unit economics work, and how to go to market. GlobalPilot AI answers them with traceable data instead of guesswork:

- **Open data only.** UN Comtrade public preview API (annual imports by HS4 product and reporting economy), World Bank World Development Indicators, Frankfurter/ECB reference rates with an ExchangeRate-API fallback, and Natural Earth map geometry. No scraping and no unauthorized marketplace APIs.
- **Real machine learning.** A pooled XGBoost model trained on genuine historical trade data, compared against four baselines with chronological splits and reported with held-out metrics.
- **Deterministic analytics.** Scoring, forecasting, profitability, competitor and supplier analysis are computed in Python; the optional LLM never performs arithmetic and never invents figures.
- **Honest data handling.** Import statistics are presented as a trade-based demand proxy, not consumer sales. Tariff rates and legal requirements are never invented — only official lookup portals are linked. Fictional demo suppliers and competitors are explicitly labeled `demo_sample`.

## 2. Problem statement

Small and medium-sized enterprises and student sellers rarely have analysts, market-research subscriptions or data-science teams. Public trade and macroeconomic data exist but are fragmented, technical and difficult to convert into decisions, while general-purpose chatbots tend to produce confident but unverifiable numbers.

GlobalPilot AI addresses this by combining legitimate open data, transparent scoring formulas, an evaluated forecasting model and specialized agents that explain their outputs:

1. Turn trade and macro data into explainable product and market opportunity scores with adjustable weights.
2. Train and honestly evaluate a forecasting model for import demand.
3. Provide deterministic financial, supplier and competitor analysis where every figure traces to data or explicit user assumptions.
4. Coordinate eight runtime agents into one complete business-intelligence report and PDF.
5. Remain fully usable offline for demonstrations, with optional LLM enhancement.

## 3. Main features

| Module | Capabilities |
| --- | --- |
| **Dashboard** | KPI cards, interactive ECharts world map with country detail panel, market ranking, global demand trend, top product opportunities, live agent activity feed, research-project workspace |
| **Product Discovery** | Search by name or HS code (EN/ZH), category filter, ranked product opportunities with size / growth / momentum / market breakdown, product comparison |
| **Market Intelligence** | Compare up to 40 markets with six adjustable weights, normalized 0–100 scores, grades, component explanations, radar and breakdown charts, score map, excluded-country reasons, country profile panel |
| **Demand Forecasting** | XGBoost and four baselines, 1–5 year horizon, forecast chart with 90 % uncertainty band, held-out MAE/RMSE/WAPE, backtest table, model comparison, feature importance, global evaluation report, CSV export |
| **Competitor Analysis** *(signed in)* | CRUD records, CSV import/export with row-level validation, price statistics and bands, positioning, value score, deterministic opportunities, evidence, demo-sample labeling |
| **Supplier Evaluation** *(signed in)* | CRUD records, CSV import/export, adjustable weights (price, delivery, reliability, quality), graded ranking, component breakdown, verification flags, evidence |
| **Profitability** | Per-unit landed cost, duty, platform/payment fees, marketing, profit, margin, ROI and break-even price; editable assumptions including FX; comparison of 2–6 scenarios; saved scenarios |
| **Marketing Studio** | Localized listing titles, bullet points, descriptions, SEO keywords, ad headlines/descriptions, campaign ideas and hashtags in English, 简体中文, Español, Français, Deutsch and العربية; four channels; three tones; offline templates plus optional LLM enhancement |
| **AI Research Assistant** | Grounded answers for market, forecast, profitability, supplier, competitor, HS-code, product and marketing questions with citations, evidence, suggestions and limitations; computes profit from numbers in the question; refuses to invent tariffs or legal rules |
| **Reports** *(signed in)* | Central orchestrator run (8 agents + synthesis), executive summary, market analysis, forecast, trade intelligence, competitor/supplier/profitability/marketing sections, optional research answer, prioritized recommendations, assumptions, limitations, sources, agent execution trace, PDF export, saved reports |
| **Administration** *(admin)* | Platform statistics, data-source registry with live refresh (World Bank and FX synchronous, Comtrade in the background), user management, LLM settings, model artefacts; API keys are read from environment variables only |
| **Accounts** | Registration and login, bcrypt password hashing, JWT (HS256), profile and password change, role-based access, ownership checks |
| **Platform** | English/中文 localization, light and dark themes, responsive desktop and mobile layouts, loading/empty/error states, per-IP rate limiting, input validation |

## 4. System architecture

```mermaid
%% GlobalPilot AI — System Architecture
%% Rendered in README.md §4 and docs/diagrams/README.md
flowchart TB
  subgraph clients["Users"]
    direction LR
    U1["Business user<br/>SME seller / analyst"]
    U2["Administrator"]
  end

  subgraph frontend["Frontend — Next.js 16 · port 3000"]
    direction LR
    FE1["App Router pages (15)<br/>EN / 中文 · light / dark<br/>ECharts · WorldMap · ForecastChart · ReportView"]
    FE2["lib/api.ts<br/>typed fetch client · JWT header"]
    FE3["Offline assets<br/>Natural Earth GeoJSON · i18n · design tokens"]
    FE1 --> FE2
    FE1 --- FE3
  end

  subgraph backend["Backend — FastAPI · port 8000"]
    direction LR
    API["/api/v1 routers (17)<br/>auth · projects · products · countries · fx · dashboard<br/>markets · trade · forecast · competitors · suppliers<br/>profitability · marketing · assistant · agents · reports · admin"]
    CORE["Core<br/>Pydantic validation · JWT / bcrypt<br/>rate limiter · CORS"]
    ORCH["LangGraph Orchestrator<br/>+ 8 runtime agents"]
    DET["Deterministic services<br/>scoring · forecasting runtime · profitability<br/>competitor · supplier · marketing · assistant"]
    ML["Forecast runtime<br/>XGBoost + 4 baselines"]
    PDF["PDF reports<br/>ReportLab + matplotlib"]
    LLM["Optional LLM client<br/>DeepSeek-compatible<br/>cached · offline fallback"]
    API --> CORE
    API --> ORCH
    ORCH --> DET
    API --> DET
    API --> PDF
    DET --> ML
    DET -.->|"optional"| LLM
  end

  subgraph data["Data layer"]
    direction LR
    DB[("PostgreSQL 16 · Docker<br/>SQLite · local dev / tests")]
    ART[("Model artefacts<br/>forecast_artifacts.joblib<br/>evaluation_report.json")]
    CACHE[("ai_cache table")]
  end

  subgraph sources["External data sources"]
    direction LR
    S1["UN Comtrade<br/>public preview API"]
    S2["World Bank WDI<br/>API v2"]
    S3["Frankfurter / ECB<br/>+ ExchangeRate-API"]
    S5["Optional LLM endpoint"]
  end

  subgraph pipeline["Offline data pipeline — backend/scripts"]
    direction LR
    DL["download_comtrade<br/>download_worldbank · download_fx"] --> BUILD["build_dataset.py<br/>validate · clean · dedupe"]
    BUILD --> SEED["seed.py"]
    BUILD --> TRAIN["train_forecast.py"]
  end

  U1 --> FE1
  U2 --> FE1
  FE2 -->|"HTTPS JSON + Bearer JWT"| API
  API --> DB
  DET --> DB
  ML --> ART
  LLM --> CACHE
  S1 --> DL
  S2 --> DL
  S3 --> DL
  SEED --> DB
  TRAIN --> ART
  API -.->|"admin refresh"| S1
  API -.->|"admin refresh"| S2
  API -.->|"admin refresh"| S3
  LLM -.->|"only when API key is configured"| S5

  classDef ext fill:#e0f2fe,stroke:#0369a1,color:#0c2a4d
  classDef store fill:#e3f5f1,stroke:#0d9488,color:#0f1e3d
  class S1,S2,S3,S5 ext
  class DB,ART,CACHE store
```

- **Frontend** (`frontend/`): Next.js App Router pages call the backend through a typed fetch client (`src/lib/api.ts`) that attaches the JWT when present. Charts use ECharts, including the world map built from the committed Natural Earth GeoJSON.
- **Backend** (`backend/app/`): 17 FastAPI routers under `/api/v1`, Pydantic request validation, JWT/bcrypt security, a per-IP sliding-window rate limiter, deterministic services, the LangGraph orchestrator and the forecasting runtime.
- **Data layer**: PostgreSQL 16 in Docker Compose (SQLite for local development and tests), 18 SQLAlchemy tables managed by Alembic, model artefacts under `backend/ml/artifacts/`, and an `ai_cache` table for optional LLM responses.
- **Offline pipeline** (`backend/scripts/`): cached and throttled downloads, validation and cleaning, model training, and an idempotent seed script.

Detailed architecture, including deployment and module diagrams, is in [`ARCHITECTURE.md`](ARCHITECTURE.md); the API contract is in [`API_CONTRACT.md`](API_CONTRACT.md).

## 5. AI workflow

```mermaid
%% GlobalPilot AI — Multi-Agent Architecture (LangGraph orchestrator + 8 runtime agents)
%% Rendered in README.md §5 and docs/diagrams/README.md
flowchart TB
  REQ["POST /api/v1/agents/report<br/>product · markets · pricing · marketing options · research question"]

  subgraph S1["Stage 1 — Market context"]
    PD["1 · Product Discovery Agent<br/>ranks catalog opportunities<br/>size · growth · momentum · market"]
    MI["2 · Market Intelligence Agent<br/>six-component scores · ranks markets<br/>selects target market"]
    PD --> MI
  end

  subgraph S2["Stage 2 — Demand and trade · target market"]
    DF["3 · Demand Forecasting Agent<br/>XGBoost / baselines · backtests<br/>90% interval · limitations"]
    TI["4 · Trade Intelligence Agent<br/>flows · HS mapping · constraints<br/>official tariff portals only"]
  end

  subgraph S3["Stage 3 — Commercial analysis · independent"]
    CA["5 · Competitor Analysis Agent<br/>user + demo_sample records · FX<br/>price bands · positioning"]
    SE["6 · Supplier Evaluation Agent<br/>weighted scores · grades · flags"]
    PA["7 · Profitability Analysis Agent<br/>landed cost · margin · ROI · break-even"]
  end

  subgraph S4["Stage 4 — Go-to-market"]
    LM["8 · Localized Marketing Agent<br/>6 languages · offline templates<br/>optional cached LLM"]
    RA["Research Assistant · service<br/>grounded answer · citations"]
  end

  STATE["ReportState<br/>validated sections · sources · agent_runs"]
  SYN["Synthesize<br/>executive summary · prioritized recommendations<br/>assumptions · limitations · data sources"]
  OUT["Report JSON<br/>saved to ai_reports when authenticated → PDF"]
  NOTE["Failure isolation: a failing node is recorded as failed,<br/>dependants are skipped, and the report is marked partial"]

  REQ --> PD
  MI -->|"target market"| DF
  MI -->|"target market"| TI
  MI -->|"target market"| LM
  REQ -->|"pricing"| PA
  REQ -->|"pricing"| CA
  REQ -->|"research question"| RA
  PD --> STATE
  MI --> STATE
  DF --> STATE
  TI --> STATE
  CA --> STATE
  SE --> STATE
  PA --> STATE
  LM --> STATE
  RA --> STATE
  STATE -.-> NOTE
  STATE --> SYN --> OUT

  classDef orch fill:#e8efff,stroke:#2563eb,color:#0f1e3d
  classDef out fill:#e3f5f1,stroke:#0d9488,color:#0f1e3d
  classDef note fill:#fef3c7,stroke:#d97706,color:#1f2937
  class STATE,SYN orch
  class OUT out
  class NOTE note
```

| # | Runtime agent | Responsibility | Data sources | LLM |
| ---: | --- | --- | --- | --- |
| 1 | **Product Discovery** | Ranks HS4 products by weighted import opportunity (size 30 %, growth 30 %, momentum 20 %, average market score 20 %, adjustable) | UN Comtrade, World Bank | No |
| 2 | **Market Intelligence** | Scores markets 0–100 from six normalized components, grades A–D, selects the target market and explains each result | UN Comtrade, World Bank | No |
| 3 | **Demand Forecasting** | Runs XGBoost or a baseline model, backtests, derives 90 % intervals and states limitations | UN Comtrade, model artefacts | No |
| 4 | **Trade Intelligence** | Reports top importers and shares, HS4 mapping, data-derived constraints and official tariff portal links | UN Comtrade, World Bank, official portals (links only) | No |
| 5 | **Competitor Analysis** | Price statistics, bands, price index, value score and deterministic opportunities from user-provided and labeled demo records | User data, `demo_sample` rows, FX | No |
| 6 | **Supplier Evaluation** | Weighted scores (price 30 %, delivery 20 %, reliability 30 %, quality 20 %, adjustable), grades and verification flags | User data, `demo_sample` rows, FX | No |
| 7 | **Profitability Analysis** | Landed cost, duty, fees, profit, margin, ROI and break-even price | User assumptions, FX | No |
| 8 | **Localized Marketing** | Listing copy, SEO keywords, ads and campaign ideas in six languages and four channels | Product catalog, user features | Optional |
| — | **Central Orchestrator** | LangGraph `StateGraph` executes the agents, records status and duration per node, isolates failures and synthesizes the report | All of the above | Optional (assistant) |

The **AI Research Assistant** is an orchestrator service with deterministic intent detection and grounded answers; it is not counted as a ninth agent. `GET /api/v1/agents` exposes the agent registry and `POST /api/v1/agents/run` runs any agent individually.

**Offline-first with optional LLM.** When `DEEPSEEK_API_KEY` is empty (the default), `demo_mode` is `true`: marketing templates, assistant answers, scoring, forecasts, reports and PDFs are produced deterministically. When a key is configured and the LLM is enabled, marketing copy and assistant answers may be enhanced through an OpenAI-compatible DeepSeek endpoint; responses are cached and any failure falls back to offline output with a note.

All diagrams: [`docs/diagrams/README.md`](docs/diagrams/README.md).

## 6. Technology stack

| Layer | Technologies (versions verified in this repository) |
| --- | --- |
| Frontend | Next.js 16.5.3 (App Router), React 19.3.1, TypeScript 5 (strict), Tailwind CSS 4.3.3, Apache ECharts 6.1, lucide-react, Vitest 5 + Testing Library + jsdom |
| Backend | Python 3.13+ (verified on 3.15.2 locally and `python:3.13-slim` in Docker), FastAPI 0.170.2, uvicorn 0.58.0, Pydantic 2.14.4, SQLAlchemy 2.1.10, Alembic 1.20.1, bcrypt 5.1.0, PyJWT 2.15.1 |
| AI orchestration | LangGraph 1.3.6 (`StateGraph`), optional DeepSeek-compatible chat-completions client (httpx) with database caching |
| Machine learning | scikit-learn 1.10.0, XGBoost 3.5.0, pandas 3.1.2, NumPy 2.6.0, joblib 1.6.0 |
| Reporting | ReportLab 5.2.0, matplotlib 3.11.2 (charts embedded in PDF; `STSong-Light` font for Chinese text) |
| Database | PostgreSQL 16 (Docker Compose, psycopg 3.3.11), SQLite (local development and tests) |
| Data sources | UN Comtrade public preview API, World Bank Indicators API v2, Frankfurter (ECB reference rates) with ExchangeRate-API open access, Natural Earth 1:110m GeoJSON |
| Deployment & CI | Docker, Docker Compose, GitHub Actions (`checkout@v7`, `setup-python@v7`, `setup-node@v7`) |
| Testing | pytest 9.2.0 + FastAPI TestClient (62 tests), Vitest (58 tests), Playwright with Chrome (18 E2E steps) |

Exact pins: `backend/requirements.txt` (direct dependencies), `backend/requirements.lock.txt` (full freeze) and `frontend/package-lock.json`.

## 7. Application screenshots

All screenshots were captured from the running application by the Playwright suite (`e2e/run-e2e.mjs`); none are mock-ups. The full set (31 images) is in [`docs/screenshots/`](docs/screenshots/).

| Landing | Dashboard |
| --- | --- |
| ![Landing page](docs/screenshots/01-landing.png) | ![Dashboard](docs/screenshots/02-dashboard.png) |

| Dashboard in Chinese, dark theme | Product discovery |
| --- | --- |
| ![Dashboard dark Chinese](docs/screenshots/03-dashboard-zh-dark.png) | ![Products](docs/screenshots/04-products.png) |

| Market intelligence | Demand forecasting |
| --- | --- |
| ![Markets](docs/screenshots/05-markets.png) | ![Forecast](docs/screenshots/06-forecast.png) |

| Competitor analysis | Supplier evaluation |
| --- | --- |
| ![Competitors](docs/screenshots/07-competitors.png) | ![Suppliers](docs/screenshots/08-suppliers.png) |

| Profitability calculator | Marketing Studio |
| --- | --- |
| ![Profitability](docs/screenshots/09-profitability.png) | ![Marketing](docs/screenshots/10-marketing.png) |

| AI Research Assistant | Decision report with agent trace |
| --- | --- |
| ![Assistant](docs/screenshots/11-assistant.png) | ![Report](docs/screenshots/12-reports.png) |

| Administration: data sources | Administration: settings and model artefacts |
| --- | --- |
| ![Admin sources](docs/screenshots/14b-admin-sources.png) | ![Admin settings](docs/screenshots/14d-admin-settings.png) |

| Mobile dashboard | Mobile navigation |
| --- | --- |
| ![Mobile dashboard](docs/screenshots/15-mobile-dashboard.png) | ![Mobile menu](docs/screenshots/15b-mobile-menu.png) |

## 8. Data sources

| Source | Organization | What is used | License / terms |
| --- | --- | --- | --- |
| [UN Comtrade](https://comtradeapi.un.org/public/v1/preview) public preview API | United Nations Statistics Division | Annual imports (USD), HS4 product, reporting economy, partner = World, 2015–2025 | UN Comtrade terms of use; attribution required |
| [World Bank WDI](https://api.worldbank.org/v2) API v2 | World Bank Group | 13 indicators: GDP, GDP per capita, GDP growth, population, inflation, trade openness, internet use, urbanisation, FDI, merchandise trade | CC BY 4.0 |
| [Frankfurter](https://api.frankfurter.app) + [ExchangeRate-API](https://open.er-api.com/v6/latest/USD) open access | ECB reference rates; ExchangeRate-API | Daily reference FX, USD base, 32 currencies (ECB primary, fallback for currencies not covered by the ECB) | ECB reference rates (public); ExchangeRate-API open access |
| [Natural Earth](https://www.naturalearthdata.com) 1:110m Admin 0 | Natural Earth | World map geometry (`frontend/public/geo/world-countries.geojson`) | Public domain |

**Collected dataset:** 20 HS4 product categories × 40 reporting economies × 11 years (2015–2025) = **8,720 annual import observations** (800 series; all 40 reporters through 2023, 38 in 2024–2025 because ARE and VNM have not yet reported those years). World Bank: **5,669** indicator observations for the same 40 economies. FX: **32** currencies (snapshot dated 2026-12-28). The preview API allows one period and at most 500 records per request, so the downloader batches reporters into two groups, throttles requests and caches raw responses.

Download, validation rules, quality report and update commands are documented in [`docs/DATA_SOURCES.md`](docs/DATA_SOURCES.md). Live refresh is available from the admin console and reuses the same pipeline code. No marketplace scraping is performed; competitor and supplier datasets consist of user-provided records and clearly labeled fictional demo samples.

## 9. Machine learning methodology and results

The forecasting target is annual import value (USD) per HS4 product and market — a trade-based demand proxy. From 8,720 observations, 14 features are built per series and target year using only data from earlier years (lags, log-growth values, rolling mean and standard deviation, cross-sectional product and country growth). XGBoost is trained on pooled features to predict log-growth and compared against naive, seasonal naive (lag 2), moving average (3 years) and log-linear trend baselines.

| Model | Validation MAE (USD) | Validation WAPE | Test MAE (USD) | Test RMSE (USD) | Test WAPE |
| --- | ---: | ---: | ---: | ---: | ---: |
| **XGBoost (selected)** | **302,013,700** | **12.791 %** | **364,458,843** | **3,087,958,856** | **13.851 %** |
| Naive (last value) | 308,300,143 | 13.057 % | 383,769,896 | 3,289,250,126 | 14.585 % |
| Moving average (3 years) | 378,811,158 | 16.044 % | 453,183,075 | 3,713,440,470 | 17.223 % |
| Log-linear trend | 379,130,838 | 16.057 % | 466,150,590 | 3,321,261,450 | 17.716 % |
| Seasonal naive (lag 2) | 478,530,235 | 20.267 % | 507,992,262 | 4,207,696,484 | 19.307 % |

- **Splits:** train ≤ 2021 → validation 2022–2023 (1,600 series-years); train ≤ 2023 → test 2024–2025 (1,520 series-years); train ≤ 2025 → production model.
- **Selection:** lowest validation WAPE only (XGBoost). Hyperparameters and the 0.4 log-growth shrinkage were tuned on validation; the test set was used once.
- **Artefacts:** `forecast_artifacts.joblib` (validation, test and production XGBoost models, held-out predictions, residual quantiles), `evaluation_report.json`, four charts.
- **Runtime:** `POST /api/v1/forecast` returns history, a 1–5 year recursive forecast with 90 % intervals (empirical residual quantiles widened by √horizon), backtest table, per-series model comparison, feature importance and CSV export.

Full methodology, feature importance and limitations: [`docs/MODEL_EVALUATION.md`](docs/MODEL_EVALUATION.md).

## 10. Installation and usage

### Option A — Docker Compose (full stack)

```bash
git clone https://github.com/Sangamp57/GlobalPilot_AI.git
cd GlobalPilot_AI
cp .env.example .env          # optional: set SECRET_KEY, passwords or DEEPSEEK_API_KEY
docker compose up -d --build
```

| Service | URL |
| --- | --- |
| Frontend | http://localhost:3000 |
| Backend API and Swagger UI | http://localhost:8000/docs |
| Health check | http://localhost:8000/health |
| PostgreSQL | localhost:5432 (`globalpilot` / `globalpilot`) |

The backend container applies Alembic migrations, runs the idempotent seed script and starts uvicorn. The frontend build receives `NEXT_PUBLIC_API_URL` (default `http://localhost:8000/api/v1`) as a build argument.

### Option B — Local development

```bash
# Backend (http://localhost:8000)
cd backend
python -m venv .venv
# Windows: .venv\Scripts\activate      Linux/macOS: source .venv/bin/activate
pip install -r requirements.txt
alembic upgrade head
python scripts/seed.py
uvicorn app.main:app --port 8000

# Frontend (http://localhost:3000) — second terminal
cd frontend
cp .env.example .env.local
npm install
npm run dev
```

### Demo accounts

| Role | Email | Password |
| --- | --- | --- |
| Standard seller | `demo@globalpilot.ai` | `Demo1234!` |
| Administrator | `admin@globalpilot.ai` | `Admin1234!` |

Both accounts can be filled with one click on the login page. Change all credentials and `SECRET_KEY` for non-demo deployments.

### Configuration

Copy `.env.example` to `.env`. Key variables: `SECRET_KEY`, `ACCESS_TOKEN_EXPIRE_MINUTES` (720), `CORS_ORIGINS`, `DATABASE_URL` (SQLite default; Compose sets PostgreSQL), `ADMIN_*` / `DEMO_*` accounts, `DEEPSEEK_API_KEY`, `DEEPSEEK_BASE_URL`, `DEEPSEEK_MODEL`, `LLM_ENABLED`, `RATE_LIMIT_ENABLED`, `TRUST_PROXY_HEADERS` and the frontend `NEXT_PUBLIC_API_URL`. API keys are read only from environment variables and are never stored in or returned by the API.

### Database and datasets

- Migrations: `cd backend && alembic upgrade head` (verified on SQLite and PostgreSQL 16; schema details in [`docs/DATABASE.md`](docs/DATABASE.md)).
- Seed: `python scripts/seed.py` (20 products, 40 countries, 8,720 trade rows, 5,669 indicators, 32 FX rates, labeled demo suppliers/competitors, ML registry, baseline market scores, demo accounts).
- Refresh data from source: `python scripts/data/download_comtrade.py`, `download_worldbank.py`, `download_fx.py`, `build_dataset.py`, then `seed.py` — or use Admin → Data sources.
- Retrain models: `python scripts/train_forecast.py`, then `python scripts/seed.py`.

### Usage examples

- **Five-minute analysis without an account:** Dashboard → Products (search `phone` or HS `8517`) → Markets (Run scoring, adjust weights) → Forecast (Run forecast, Download CSV) → Profitability (Calculate, add scenarios, Compare scenarios) → Marketing Studio (choose 简体中文, add features, Generate copy) → AI Assistant (*"Which markets are best for HS 8517?"*).
- **Full business-intelligence report:** sign in as the demo seller → Reports → select HS 8517 → add a research question → open Advanced options and enable profitability assumptions → Generate report → review sections and the agent execution trace → Download PDF.
- **Profitability via the assistant:** *"cost 100 yuan, selling price 40 USD, shipping 3, duty 10%, platform fee 10%"* returns landed cost, profit, margin and break-even with the formulas cited.
- **Administration:** Admin → Data sources (refresh World Bank, FX or Comtrade), Users (activate/deactivate, change role), Settings (LLM switch and model artefacts).

Step-by-step instructions: [`docs/USER_GUIDE.md`](docs/USER_GUIDE.md). Competition walkthrough and judges' Q&A: [`docs/COMPETITION_DEMO.md`](docs/COMPETITION_DEMO.md).

## 11. Project structure

```
GlobalPilot AI/
├── backend/
│   ├── app/
│   │   ├── main.py                 # FastAPI app, CORS, rate limiter, /health
│   │   ├── core/                   # settings, security (bcrypt/JWT), rate limiter, dependencies
│   │   ├── db/session.py           # engine, session, Base (SQLite and PostgreSQL)
│   │   ├── models/models.py        # 18 ORM tables with constraints and indexes
│   │   ├── schemas/api.py          # Pydantic request models
│   │   ├── api/v1/                 # 17 routers (auth, projects, products, markets, …)
│   │   ├── services/               # scoring, forecasting, profitability, competitor, supplier,
│   │   │                           # marketing, assistant, llm, pdf, fx, cache, serializers
│   │   ├── agents/                 # 8 specialist agents, LangGraph orchestrator, registry
│   │   └── ml/train.py             # feature engineering, training, evaluation, charts
│   ├── alembic/                    # initial migration (SQLite and PostgreSQL verified)
│   ├── scripts/
│   │   ├── data/                   # catalog, download_comtrade/worldbank/fx, build_dataset
│   │   ├── train_forecast.py       # retrain models and regenerate artefacts
│   │   └── seed.py                 # idempotent database seeding
│   ├── data/processed/             # cleaned datasets (committed)
│   ├── ml/artifacts/               # models (.joblib), evaluation_report.json, charts
│   ├── tests/                      # 62 pytest tests
│   └── Dockerfile · requirements.txt · requirements.lock.txt
├── frontend/
│   ├── src/app/                    # 15 pages (App Router)
│   ├── src/components/             # shell, charts, reports, UI kit, guards
│   ├── src/lib/                    # typed API client, types, i18n, formatters, hooks
│   ├── src/lib/__tests__/          # 58 Vitest tests
│   ├── public/geo/world-countries.geojson
│   └── Dockerfile · package.json · vitest.config.mts
├── e2e/                            # Playwright browser verification (18 steps)
├── docs/
│   ├── diagrams/                   # 12 Mermaid diagrams (.mmd, .svg, .png) + index
│   ├── screenshots/                # 31 screenshots captured from the running app
│   ├── DATABASE.md · DATA_SOURCES.md · MODEL_EVALUATION.md
│   ├── TEST_REPORT.md · USER_GUIDE.md · DESIGN_SYSTEM.md
│   └── COMPETITION_DEMO.md
├── .github/workflows/ci.yml        # GitHub Actions CI
├── docker-compose.yml              # PostgreSQL 16 + backend + frontend
├── API_CONTRACT.md · ARCHITECTURE.md · AGENTS.md · REQUIREMENTS.md
├── CONTRIBUTING.md · CHANGELOG.md · DECISIONS.md · TASKS.md · PROGRESS.md
└── .env.example
```

## 12. Testing

```bash
# Backend: 62 unit and integration tests (real Alembic migration and seed on a fresh SQLite database)
cd backend && python -m pytest -q

# Frontend: 58 Vitest tests, type check, lint and production build
cd frontend && npm test && npm run typecheck && npm run lint && npm run build

# End-to-end: 18 Playwright steps (needs backend on :8000 and frontend on :3000)
cd e2e && npm install && npm test
```

The test suite covers security (bcrypt, JWT, rate limiting, proxy-header spoofing), scoring and profitability formulas, all public and authenticated API flows, CSV import/export validation, the orchestrator and PDF generation, ownership rules, admin features and the optional LLM client with a mocked transport. The Playwright suite drives every page against the running stack, downloads a real CSV and PDF, and was executed both on the local stack and on the Docker Compose production stack. GitHub Actions runs the backend and frontend jobs on every push and pull request to `main`.

Actual results, CI history and residual gaps: [`docs/TEST_REPORT.md`](docs/TEST_REPORT.md).

## 13. Known limitations

- **Demand proxy:** UN Comtrade import statistics measure trade demand, not consumer sales. Data is annual and aggregated at HS4 level; monthly seasonality is not modeled.
- **Coverage:** 20 product categories and 40 reporting economies; ARE and VNM report through 2023 only and are excluded from scoring comparisons and test metrics.
- **Forecast uncertainty:** forecasts beyond one year are recursive; 90 % intervals come from empirical validation residuals widened by √horizon and are approximate. XGBoost cannot extrapolate beyond the training range, so its predicted growth is shrunk and bounded.
- **Tariffs and legal rules:** not included; the platform links to official portals (WCO, WTO, EU TARIC, US HTS, China Customs) and never reproduces rates.
- **Competitor and supplier data:** no authorized marketplace credentials are available; these modules rely on user-provided records and clearly labeled fictional `demo_sample` datasets (four suppliers and four competitors per product).
- **Optional LLM:** requires a user-supplied DeepSeek-compatible API key. Automated tests exercise the client with a mocked HTTP transport; offline mode is fully verified end to end.
- **FX rates:** indicative daily reference snapshot (2026-12-28), not transaction rates; 32 currencies supported.
- **Rate limiting:** in-memory per process, suitable for the single-process competition deployment; a multi-worker deployment would need a shared store such as Redis.
- **Deployment:** Docker Compose was built and verified on Docker Desktop with Linux containers; it publishes ports 3000, 8000 and 5432 on the host.

## 14. Team information

| | |
| --- | --- |
| **Team** | Newton |
| **University** | Yunnan University (云南大学) |
| **Competition** | National University E-commerce Innovation Competition (三创赛) |
| **Project** | GlobalPilot AI (智航跨境) |
| **Repository** | https://github.com/Sangamp57/GlobalPilot_AI |

GlobalPilot AI was designed and developed by Team Newton. The project combines open trade-data engineering, machine-learning forecasting, multi-agent orchestration, full-stack web development and interface design. Development milestones and design decisions are recorded in `CHANGELOG.md`, `TASKS.md`, `PROGRESS.md` and `DECISIONS.md`; contribution guidelines are in `CONTRIBUTING.md`.

## 15. References

- United Nations Statistics Division — *UN Comtrade Database*, public preview API: https://comtradeapi.un.org/public/v1/preview
- World Bank — *World Development Indicators*, API v2: https://api.worldbank.org/v2 (CC BY 4.0)
- Frankfurter — ECB daily reference exchange rates: https://api.frankfurter.app ; ExchangeRate-API open access: https://open.er-api.com/v6/latest/USD
- Natural Earth — *Admin 0 – Countries* (1:110m): https://www.naturalearthdata.com (public domain)
- Chen, T. & Guestrin, C. (2016). *XGBoost: A Scalable Tree Boosting System*. Proceedings of KDD '16.
- Hyndman, R. J. & Athanasopoulos, G. *Forecasting: Principles and Practice* (3rd ed.) — forecast evaluation and prediction intervals.
- LangGraph — stateful agent orchestration: https://github.com/langchain-ai/langgraph
- Official documentation of FastAPI, SQLAlchemy, Alembic, Pydantic, ReportLab, matplotlib, scikit-learn, Next.js and Apache ECharts.
- World Customs Organization HS Nomenclature, WTO Tariffs, EU TARIC, US ITC HTS and China Customs — official tariff lookup portals linked in the application.
