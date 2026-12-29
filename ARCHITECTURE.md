# GlobalPilot AI — System Architecture

GlobalPilot AI (智航跨境) is a cross-border e-commerce intelligence platform that combines open trade statistics, macroeconomic indicators, a trained forecasting model and eight specialized runtime agents under a LangGraph orchestrator. This document describes the implemented architecture; the full diagram index is in [`docs/diagrams/README.md`](docs/diagrams/README.md).

## 1. System context and high-level architecture

```mermaid
%% GlobalPilot AI — System Context Diagram
%% Rendered in ARCHITECTURE.md and docs/diagrams/README.md
flowchart LR
  subgraph PEOPLE["People"]
    BU["Business users<br/>SME sellers, exporters, analysts"]
    AD["Administrators"]
  end

  subgraph SYSTEM["GlobalPilot AI"]
    UI["Next.js web application<br/>bilingual EN / 中文 · light and dark · dashboards · reports"]
    API["FastAPI backend<br/>REST API · authentication · rate limiting"]
    CORE["Runtime AI and ML<br/>LangGraph orchestrator · 8 agents · XGBoost forecasts"]
    STORE[("PostgreSQL or SQLite<br/>datasets · reports · agent logs · model registry")]
    UI -->|"REST /api/v1 · JSON + JWT"| API
    API --> CORE
    API --> STORE
    CORE --> STORE
  end

  subgraph EXT["External systems"]
    CT["UN Comtrade<br/>annual import statistics"]
    WB["World Bank<br/>World Development Indicators"]
    FX["Frankfurter ECB rates<br/>+ ExchangeRate-API fallback"]
    LLM["Optional DeepSeek-compatible<br/>LLM endpoint"]
  end

  BU -->|"HTTPS :3000"| UI
  AD -->|"HTTPS :3000 · admin console"| UI
  API -.->|"offline download scripts and admin refresh"| CT
  API -.->|"offline download scripts and admin refresh"| WB
  API -.->|"offline download scripts and admin refresh"| FX
  API -.->|"only when an API key is configured"| LLM
  API -.- RULE["Data policy<br/>no marketplace scraping<br/>no unauthorized APIs<br/>demo suppliers and competitors<br/>are labeled fictional samples"]

  classDef person fill:#e8efff,stroke:#2563eb,color:#0f1e3d
  classDef system fill:#e3f5f1,stroke:#0d9488,color:#0f1e3d
  classDef ext fill:#e0f2fe,stroke:#0369a1,color:#0c2a4d
  classDef note fill:#fef3c7,stroke:#d97706,color:#1f2937
  class BU,AD person
  class UI,API,CORE,STORE system
  class CT,WB,FX,LLM ext
  class RULE note
```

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

| Layer | Implementation |
| --- | --- |
| Frontend | Next.js 16 App Router (15 pages), TypeScript strict, Tailwind CSS v4, Apache ECharts 6, typed API client with JWT header, bilingual EN/中文 i18n, light/dark themes |
| Backend | FastAPI, 17 routers under `/api/v1`, Pydantic validation, bcrypt + JWT (HS256), per-IP sliding-window rate limiter, CORS allow-list |
| AI orchestration | LangGraph `StateGraph` executing eight specialist agents and a synthesis step; optional DeepSeek-compatible LLM client with database caching and offline fallback |
| Deterministic services | Market and product scoring, forecasting runtime, profitability, competitor analysis, supplier evaluation, marketing templates, research assistant, PDF generation |
| Data layer | SQLAlchemy 2.0 models (18 tables), Alembic migrations, PostgreSQL 16 in Docker Compose, SQLite for local development and tests |
| Offline data pipeline | Comtrade, World Bank and FX downloaders with raw-response cache, validation and cleaning in `build_dataset.py`, idempotent `seed.py`, `train_forecast.py` |

External systems are limited to legitimate public services: UN Comtrade public preview API, World Bank Indicators API v2, Frankfurter (ECB reference rates) with an ExchangeRate-API fallback, Natural Earth map geometry and an optional DeepSeek-compatible LLM endpoint. No marketplace scraping or unauthorized API is used.

## 2. Repository layout and application modules

```
GlobalPilot AI/
├── backend/                 # FastAPI backend, data pipeline, ML, runtime agents, tests
├── frontend/                # Next.js application, components, API client, Vitest tests
├── e2e/                     # Playwright end-to-end suite
├── docs/                    # diagrams, screenshots, data/ML/DB/testing/user documentation
├── .github/workflows/ci.yml # GitHub Actions (backend pytest, frontend tests + build)
├── docker-compose.yml       # PostgreSQL 16 + backend + frontend
└── *.md                     # README, architecture, API contract, requirements, agents, …
```

```mermaid
%% GlobalPilot AI — Application Module Diagram
%% Frontend modules: frontend/src · Backend modules: backend/app
%% Rendered in ARCHITECTURE.md and docs/diagrams/README.md
flowchart TB
  subgraph FEW["Frontend — frontend/src"]
    PAGES["app router pages<br/>landing · login · register · dashboard · products · markets · forecast<br/>competitors · suppliers · profitability · marketing · assistant<br/>reports · profile · admin"]
    SHELL["components/shell<br/>AppShell · sidebar · top bar · language · theme"]
    UIKIT["components/ui<br/>buttons · inputs · cards · tables · modal · tabs · badges"]
    CHARTS["components/charts<br/>EChart wrapper · WorldMap · ForecastChart"]
    REPORTV["components/reports<br/>ReportView"]
    GUARDS["components/guards and auth<br/>AuthGate · AdminGate · AuthShell"]
    LIB["lib<br/>api.ts · types.ts · i18n.ts · format.ts · hooks.ts · utils.ts"]
    PAGES --> SHELL
    PAGES --> UIKIT
    PAGES --> CHARTS
    PAGES --> REPORTV
    PAGES --> GUARDS
    PAGES --> LIB
    SHELL --> LIB
    GUARDS --> LIB
  end

  subgraph BEW["Backend — backend/app"]
    ROUTERS["api/v1 routers (17)<br/>auth · projects · products · countries · fx · dashboard<br/>markets · trade · forecast · competitors · suppliers<br/>profitability · marketing · assistant · agents · reports · admin"]
    CORE["core<br/>config · security · rate limiter · dependencies"]
    SCHEMAS["schemas/api.py<br/>Pydantic request models"]
    AGENTMOD["agents<br/>8 specialist agents · orchestrator · registry"]
    SERVICES["services<br/>scoring · forecasting · profitability · competitor<br/>supplier · marketing · assistant · llm · pdf · fx · cache"]
    DBMOD["models and db<br/>18 SQLAlchemy tables · session · Alembic migrations"]
    MLMOD["ml/train.py and ml/artifacts<br/>training · evaluation · saved models"]
    SCRIPTS["scripts<br/>data download · build_dataset · train_forecast · seed"]
    ROUTERS --> CORE
    ROUTERS --> SCHEMAS
    ROUTERS --> SERVICES
    ROUTERS --> AGENTMOD
    AGENTMOD --> SERVICES
    SERVICES --> DBMOD
    SERVICES --> MLMOD
    CORE --> DBMOD
    SCRIPTS --> DBMOD
    SCRIPTS --> MLMOD
  end

  LIB -->|"REST /api/v1 · JSON + Bearer JWT"| ROUTERS

  classDef fe fill:#e8efff,stroke:#2563eb,color:#0f1e3d
  classDef be fill:#e3f5f1,stroke:#0d9488,color:#0f1e3d
  class PAGES,SHELL,UIKIT,CHARTS,REPORTV,GUARDS,LIB fe
  class ROUTERS,CORE,SCHEMAS,AGENTMOD,SERVICES,DBMOD,MLMOD,SCRIPTS be
```

### Backend modules (`backend/app`)

| Module | Responsibility |
| --- | --- |
| `api/v1/` | 17 routers: `auth`, `projects`, `products`, `countries`, `fx`, `dashboard`, `markets`, `trade`, `forecast`, `competitors`, `suppliers`, `profitability`, `marketing`, `assistant`, `agents`, `reports`, `admin` (plus `common.py` helpers) |
| `core/` | Settings (`config.py`), password hashing and JWT (`security.py`), rate limiter middleware (`rate_limit.py`), dependencies for current/optional/admin users (`deps.py`) |
| `schemas/api.py` | Pydantic request models mirroring `API_CONTRACT.md` |
| `services/` | `scoring`, `forecasting`, `profitability`, `competitor`, `supplier`, `marketing`, `assistant`, `llm`, `pdf`, `fx`, `cache`, `serializers` |
| `agents/` | Registry metadata (`base.py`), eight agent modules and the LangGraph orchestrator (`orchestrator.py`) |
| `models/`, `db/` | SQLAlchemy models and session/engine management |
| `ml/train.py` | Feature engineering, training, chronological evaluation, artefacts and charts |

### Frontend modules (`frontend/src`)

| Module | Responsibility |
| --- | --- |
| `app/` | Landing, login, register, and the `(app)` workspace pages: dashboard, products, markets, forecast, competitors, suppliers, profitability, marketing, assistant, reports, profile, admin |
| `components/shell` | Sidebar, top bar, language switcher, theme toggle, mobile drawer |
| `components/ui` | Buttons, inputs, selects, cards, tables, modal, tabs, badges, dialogs |
| `components/charts` | Lazy ECharts wrapper with `ResizeObserver`, world map, forecast chart |
| `components/reports` | Shared report renderer with section charts and agent trace |
| `components/guards`, `auth/` | `AuthGate`, `AdminGate`, login/register shell |
| `lib/` | `api.ts` (typed fetch client), `types.ts`, `i18n.ts`, `format.ts`, `hooks.ts`, `utils.ts` |

## 3. Request flow: business intelligence report

`POST /api/v1/agents/report` is the central integration point. The route validates the payload, resolves the product and delegates to `orchestrator.run_report()`, which invokes the compiled LangGraph graph and persists one `agent_executions` row per node.

```mermaid
%% GlobalPilot AI — Business Report Generation Sequence Diagram
%% Rendered in ARCHITECTURE.md and docs/diagrams/README.md
sequenceDiagram
  autonumber
  actor User
  participant FE as Next.js Frontend
  participant API as FastAPI /api/v1/agents/report
  participant ORCH as LangGraph Orchestrator
  participant AG as 8 Specialist Agents
  participant DB as Database
  participant ML as Forecast Artefacts
  participant PDF as ReportLab and matplotlib

  User->>FE: Configure product, markets, pricing, marketing, research question
  FE->>API: POST /agents/report with options and optional Bearer token
  API->>API: Validate request with Pydantic and resolve product
  API->>ORCH: run_report(request, product, user_id)
  ORCH->>ORCH: StateGraph.invoke with ReportState
  loop 8 agents in sequence, product_discovery to localized_marketing
    ORCH->>AG: Execute node with shared state
    AG->>DB: Query trade statistics, indicators, FX and user datasets
    AG->>ML: Load forecast_artifacts.joblib when forecasting
    ML-->>AG: xgboost.full, held-out predictions, residual quantiles
    AG-->>ORCH: Section result, sources and summary
    ORCH->>DB: INSERT agent_executions with status, duration_ms, sources
  end
  opt research_question provided
    ORCH->>DB: Run grounded research assistant, intent and evidence
  end
  ORCH->>ORCH: synthesize executive summary, recommendations, assumptions, limitations, sources and 9 agent_runs
  ORCH-->>API: Report JSON with status completed or partial
  alt Authenticated user
    API->>DB: INSERT ai_reports with report_json, product and target market
    DB-->>API: report id
  else Anonymous preview
    API-->>API: id stays null and nothing is saved
  end
  API-->>FE: 200 Report JSON
  FE-->>User: Render sections, charts and agent execution trace
  opt Download PDF
    User->>FE: Click Download PDF
    FE->>API: GET /reports/{id}/pdf with Bearer token
    API->>DB: Load ai_reports and check ownership or admin role
    API->>PDF: build_report_pdf(report_json)
    PDF->>PDF: Render forecast chart with matplotlib and lay out PDF with ReportLab
    PDF-->>API: PDF bytes
    API-->>FE: application/pdf
    FE-->>User: Save GlobalPilot_Report_id.pdf
  end
```

- When the caller is authenticated the report is stored in `ai_reports` and receives an `id`; anonymous callers receive the same report with `id: null` and cannot download a PDF.
- Each node records `agent_key`, `agent_name`, `status`, `duration_ms`, `summary`, `data_sources` and `error`. A failing node is isolated: dependants are marked `skipped` and the report status becomes `partial`.
- `agent_runs` always contains nine entries (the eight agents plus the orchestrator); the optional research answer is a service call inside the orchestrator.

## 4. Market recommendation workflow

Market scoring is deterministic and explainable (`backend/app/services/scoring.py`):

```mermaid
%% GlobalPilot AI — Market Recommendation Workflow
%% Matches app/services/scoring.py, app/ml/train.py, app/agents/orchestrator.py
%% Rendered in ARCHITECTURE.md and docs/diagrams/README.md
flowchart LR
  subgraph IN["1 · Inputs"]
    direction TB
    A["Product selection<br/>catalog search by name or HS code<br/>or product_id"]
    B["Annual imports by market<br/>trade_statistics · flow = M · 2015–2025"]
    A --> B
  end

  subgraph SC["2 · Eligibility and indicators"]
    direction TB
    C{"Eligible?<br/>≥ 2 observations and<br/>latest year ≥ product max − 1"}
    C -- "No" --> X["Excluded with reason<br/>no data · insufficient history · stale data"]
    C -- "Yes" --> D1["Trade indicators<br/>latest imports · window CAGR<br/>latest YoY · mean YoY momentum"]
    C -- "Yes" --> D2["World Bank indicators · latest available<br/>GDP per capita · imports % of GDP<br/>CPI inflation"]
  end

  subgraph NR["3 · Normalization and scoring"]
    direction TB
    E["Normalize each component to 0–100<br/>log min-max: market size, economic strength<br/>min-max: growth, momentum, openness<br/>stability = 100 × max of 0 and 1 − |inflation| / 25"]
    F["Weighted score = Σ normalized × weight<br/>defaults: size 25% · growth 25% · momentum 15%<br/>economic strength 15% · openness 10% · stability 10%<br/>weights normalized to sum to 1"]
    G["Rank markets and assign grades<br/>A ≥ 75 · B ≥ 60 · C ≥ 45 · D below 45"]
    H["Explainable results<br/>component table · narrative · sources"]
    E --> F --> G --> H
  end

  subgraph OUT["4 · Target market and outputs"]
    direction TB
    I["Target market<br/>rank 1 unless the user selects another"]
    J["Demand forecast<br/>XGBoost or selected model · 1–5 years<br/>90% interval · backtest metrics"]
    K["Trade intelligence<br/>top importers · HS mapping<br/>data-derived constraints · official portals"]
    L["Recommendations and report<br/>lead market · secondary market · forecast planning<br/>profitability · competitors · suppliers · marketing"]
    M["Saved to ai_reports and exported as PDF"]
    I --> J --> L
    I --> K --> L
    L --> M
  end

  IN --> SC
  SC --> NR
  NR --> OUT

  classDef input fill:#e8efff,stroke:#2563eb,color:#0f1e3d
  classDef calc fill:#f5f7fb,stroke:#64748b,color:#0f1e3d
  classDef out fill:#e3f5f1,stroke:#0d9488,color:#0f1e3d
  class A,B,D1,D2 input
  class E,F,G,H calc
  class L,M out
```

1. **Eligibility** — a market needs at least two annual observations for the product and a latest observed year no older than the product's maximum year minus one; ARE and VNM (data through 2023) are excluded with an explicit reason.
2. **Indicators** — trade: latest imports, window CAGR (3–10 year window, default 5), latest YoY and mean YoY momentum over the last three changes; macro: World Bank GDP per capita, imports of goods and services (% of GDP) and CPI inflation (latest available per country).
3. **Normalization** — market size and economic strength use log-scaled min-max; growth, momentum and openness use min-max; stability is `100 × max(0, 1 − |inflation| / 25)`. Missing macro values use a neutral fallback and are flagged.
4. **Weighted score** — default weights 25 / 25 / 15 / 15 / 10 / 10 percent (market size, growth, momentum, economic strength, openness, stability), normalized to sum to one. Grades: A ≥ 75, B ≥ 60, C ≥ 45, otherwise D.
5. **Outputs** — per-market component table and narrative, excluded-country reasons, and a target market (rank 1 unless the user selects another) that feeds forecasting, trade intelligence and localized marketing.

## 5. Data layer

- **Trade data:** 8,720 annual import observations (20 HS4 products × 40 markets × 2015–2025, partner = World, flow = imports) with net weight and quantity when reported.
- **Macro data:** 5,669 World Bank indicator observations (13 indicators, 2015–2025).
- **FX:** 32 USD-based reference rates with per-currency source and date.
- **Caching:** raw API responses under `backend/data/raw/` (git-ignored), processed datasets under `backend/data/processed/` (committed), in-memory TTL cache for scoring and dashboard aggregates, `ai_cache` table for optional LLM responses.
- **Admin refresh:** World Bank and FX refresh synchronously and write straight to the database; the Comtrade refresh runs as a background task and updates the `data_sources` registry (`running` → `ready` / `error`).

Details: [`docs/DATA_SOURCES.md`](docs/DATA_SOURCES.md) and [`docs/DATABASE.md`](docs/DATABASE.md).

## 6. AI orchestration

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

- **State:** `ReportState` (`TypedDict`) carries the request, product, market analysis, target market, forecast, trade intelligence, competitor and supplier sections, profitability, marketing, research answer, `agent_runs`, recommendations, assumptions, limitations and sources.
- **Order:** `product_discovery → market_intelligence → demand_forecasting → trade_intelligence → competitor_analysis → supplier_evaluation → profitability_analysis → localized_marketing → research_assistant (service) → synthesize`.
- **LLM usage:** only `localized_marketing` and the research assistant may call `app/services/llm.py`. Requests to the OpenAI-compatible endpoint are cached in `ai_cache`; any network or parsing failure returns `None` and the caller falls back to deterministic offline output. No arithmetic, scoring, forecasting, tariff statement or PDF text is delegated to the LLM.
- **Agent contract:** each agent exposes `run(...) -> AgentResult(output, sources, summary)`, raises `AgentInputError` for invalid input and is registered in `AGENT_REGISTRY` (served by `GET /api/v1/agents`). `POST /api/v1/agents/run` runs an individual agent.

Agent details are in [`AGENTS.md`](AGENTS.md).

## 7. Security architecture

```mermaid
%% GlobalPilot AI — Authentication Sequence Diagram
%% Rendered in ARCHITECTURE.md and docs/diagrams/README.md
sequenceDiagram
  autonumber
  actor User
  participant FE as Next.js Frontend
  participant API as FastAPI Auth Router
  participant SEC as Security Layer
  participant DB as Database users table

  rect rgb(238, 244, 255)
    Note over User,DB: Registration — POST /api/v1/auth/register
    User->>FE: Submit email, password, full name
    FE->>API: POST /auth/register
    API->>DB: Check email uniqueness case-insensitively
    alt Email already registered
      API-->>FE: 409 Conflict
    else New email
      API->>SEC: hash_password with bcrypt, cost 12
      API->>DB: INSERT users with role user and is_active true
      API->>SEC: create_access_token HS256 with sub, role, exp
      API-->>FE: 201 access_token, token_type, user
      FE->>FE: Store token in localStorage key gp_token
    end
  end

  rect rgb(227, 245, 241)
    Note over User,DB: Login — POST /api/v1/auth/login
    User->>FE: Submit email and password
    FE->>API: POST /auth/login
    API->>DB: Fetch user by email
    API->>SEC: verify_password with bcrypt
    alt Invalid credentials
      API-->>FE: 401 Invalid email or password
    else Inactive account
      API-->>FE: 403 Account is inactive
    else Valid credentials
      API->>SEC: create_access_token, default expiry 720 minutes
      API-->>FE: 200 access_token, token_type, user
      FE->>FE: Store gp_token and load the profile
    end
  end

  rect rgb(245, 247, 251)
    Note over User,DB: Protected request — any /api/v1 route with Bearer token
    FE->>API: Request with Authorization Bearer token
    API->>SEC: decode_access_token, verify signature and expiry
    API->>DB: Load user by subject id and check is_active
    alt Missing, invalid or expired token
      API-->>FE: 401 Unauthorized
      FE->>FE: Clear gp_token and redirect to /login
    else Active user
      API->>API: Check role for admin routes and ownership for user resources
      API-->>FE: 200 Response, or 403 Forbidden, or 404 for resources of other users
    end
  end

  Note over FE,API: Auth endpoints are rate limited to 30 requests per minute per IP. Passwords are stored only as bcrypt hashes. Optional-auth endpoints such as /agents/report treat an invalid token as anonymous.
```

- **Passwords:** bcrypt hashing (cost 12); hashes are never returned by any endpoint.
- **Tokens:** JWT HS256 with `sub`, `role` and expiry (default 720 minutes); secret from `SECRET_KEY`.
- **Authorization:** role checks for `/api/v1/admin/*`; ownership checks for projects, reports, profitability scenarios, competitor and supplier records. Resources owned by other users return 404. Demo sample rows are read-only and cannot be modified or deleted.
- **Rate limiting:** in-memory sliding window per client IP — 30 requests/min for `/auth/*`, 40 requests/min for `/assistant/*`, `/marketing/*` and `/agents/report`, 300 requests/min otherwise; `X-Forwarded-For` is trusted only when `TRUST_PROXY_HEADERS=true`.
- **Input safety:** Pydantic models on all request bodies; CSV uploads limited to 2 MB and 500 rows with per-row validation error reporting; CORS restricted to `CORS_ORIGINS`.
- **Secrets:** read only from environment variables; never stored in the database or returned by the API (admin configuration masks the endpoint and omits keys).
- **Data integrity:** demo supplier/competitor records are flagged `demo_sample` and labelled in the UI, reports and PDF; tariff answers contain no invented rates.

## 8. Deployment architecture

```mermaid
%% GlobalPilot AI — Deployment Architecture (Docker Compose)
%% Matches docker-compose.yml, backend/Dockerfile and frontend/Dockerfile
%% Rendered in ARCHITECTURE.md and docs/diagrams/README.md
flowchart TB
  BR["Web browser<br/>http://localhost:3000"]

  subgraph COMPOSE["Docker Compose project globalpilot-ai · default bridge network"]
    direction TB
    subgraph FEC["frontend container · host port 3000"]
      FE["Next.js 16 production server<br/>node:22-alpine multi-stage build<br/>next start · port 3000<br/>NEXT_PUBLIC_API_URL inlined at build time"]
    end
    subgraph BEC["backend container · host port 8000"]
      BE["FastAPI + uvicorn · port 8000<br/>python:3.13-slim<br/>CMD alembic upgrade head → seed.py → uvicorn<br/>healthcheck: curl /health"]
    end
    subgraph DBC["db container · host port 5432"]
      DB[("PostgreSQL 16 · postgres:16-alpine<br/>user and database globalpilot<br/>healthcheck: pg_isready")]
    end
    VOL[("named volume pgdata<br/>/var/lib/postgresql/data")]
    FEC -->|"browser calls http://localhost:8000/api/v1"| BEC
    BEC -->|"postgresql+psycopg://globalpilot:globalpilot@db:5432/globalpilot<br/>depends_on: db service_healthy"| DBC
    DBC --- VOL
  end

  SRC["External services — optional<br/>UN Comtrade · World Bank<br/>Frankfurter / ExchangeRate-API<br/>DeepSeek-compatible LLM when API key is set"]
  ENVV["Environment variables · .env / compose<br/>SECRET_KEY · CORS_ORIGINS · ADMIN and DEMO accounts<br/>DEEPSEEK_* · POSTGRES_* · NEXT_PUBLIC_API_URL"]

  BR -->|"HTTP :3000"| FEC
  BR -->|"HTTP :8000 · API and Swagger at /docs"| BEC
  BEC -.->|"admin refresh · optional LLM"| SRC
  ENVV -.-> COMPOSE

  classDef ctr fill:#e8efff,stroke:#2563eb,color:#0f1e3d
  classDef store fill:#e3f5f1,stroke:#0d9488,color:#0f1e3d
  classDef ext fill:#e0f2fe,stroke:#0369a1,color:#0c2a4d
  class FE,BE ctr
  class DB,VOL store
  class SRC ext
```

- `docker compose up -d --build` starts `db` (PostgreSQL 16 with named volume `pgdata` and `pg_isready` healthcheck), `backend` (`python:3.13-slim`; `alembic upgrade head && python scripts/seed.py && uvicorn app.main:app --host 0.0.0.0 --port 8000`; healthcheck `curl /health`) and `frontend` (`node:22-alpine` multi-stage build; `next start` on port 3000 with `NEXT_PUBLIC_API_URL` inlined at build time).
- Local development without Docker uses the same backend with SQLite (`backend/data/globalpilot.db`) and `npm run dev` for the frontend.
- Automated verification: GitHub Actions (`.github/workflows/ci.yml`) runs the backend pytest suite and the frontend tests plus production build on every push and pull request to `main`.
- Full-stack verification: the Playwright suite (`e2e/run-e2e.mjs`) drives 18 user-level steps against the running Compose stack, including CSV and PDF downloads.

## 9. Architecture decisions

The decision log is maintained in [`DECISIONS.md`](DECISIONS.md). Key choices: legitimate open data sources, PostgreSQL with SQLite fallback, chronological ML evaluation with selection on validation WAPE, deterministic analytics with optional cached LLM, explicit labeling of demo datasets, and an offline-first design that keeps every feature usable without paid APIs.
