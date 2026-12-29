# GlobalPilot AI — Requirements Specification

**Project:** GlobalPilot AI (智航跨境) — *Discover Products. Analyze Markets. Trade Smarter.*
**Team:** Newton · **University:** Yunnan University · **Competition:** National University E-commerce Innovation Competition (三创赛)

## 1. Problem statement

Small and medium-sized enterprises (SMEs) and cross-border online sellers must make high-stakes decisions — which product to sell, which country to enter, how much demand to expect, whether unit economics work, which supplier to trust, what to write in a foreign-language listing — usually without analysts, expensive market-research subscriptions or data-science teams. Public trade statistics exist (UN Comtrade, World Bank) but are fragmented, technical and hard to translate into decisions.

## 2. Objectives

1. Turn open, legitimate trade and macroeconomic data into explainable product and market opportunity scores.
2. Train and honestly evaluate a real machine-learning demand-forecasting model (not a wrapper around an LLM).
3. Provide deterministic financial, supplier and competitor analysis where every number is traceable to data or explicit user assumptions.
4. Coordinate eight specialized application agents through a central orchestrator that produces a comprehensive business-intelligence report and PDF.
5. Work fully offline for demonstrations (no paid AI API required) while allowing optional DeepSeek-compatible LLM enhancement.
6. Be bilingual (English / 中文) and usable on desktop and mobile.

## 3. Functional requirements

### 3.1 User management
- FR-U1 Registration, login, JWT authentication, bcrypt password hashing.
- FR-U2 Profile management (name, company, locale, password change).
- FR-U3 Saved research projects linked to product/market.

### 3.2 Dashboard
- FR-D1 KPI overview (markets, products, trade observations, year range, reports, agents).
- FR-D2 Interactive world map of markets (latest imports, growth, average opportunity score).
- FR-D3 Product opportunities ranking, demand trend chart, recent agent activity.

### 3.3 Product discovery
- FR-P1 Search by product name / HS code, category filter.
- FR-P2 Ranked opportunity list with transparent weighted breakdown (size, growth, momentum, market score).

### 3.4 Market intelligence
- FR-M1 Compare multiple countries for a product with adjustable weights.
- FR-M2 Explainable 0–100 opportunity scores (six components, normalized, weighted), grade, ranking, import series.
- FR-M3 Country profile with macro indicators and top tracked products.

### 3.5 Demand forecasting
- FR-F1 Train and evaluate naive, seasonal naive, moving average, linear trend and XGBoost models on genuine Comtrade data.
- FR-F2 Chronological splits, MAE/RMSE/WAPE, model comparison table, feature importance, saved artifacts.
- FR-F3 Forecast future annual import demand with 90% uncertainty intervals, backtest actual-vs-predicted, CSV download.
- FR-F4 Always state that imports are a demand proxy, not direct consumer sales.

### 3.6 Competitor analysis
- FR-C1 CRUD and CSV import/export for user-provided or authorized competitor data.
- FR-C2 Price statistics, price bands, positioning, value score, deterministic opportunities, evidence and disclaimer.
- FR-C3 Clearly labeled demo sample dataset; never fabricate competitors or prices.

### 3.7 Supplier evaluation
- FR-S1 CRUD and CSV import/export for user-entered supplier data.
- FR-S2 Transparent weighted scoring (price, delivery, reliability, quality) with adjustable weights, grades, flags, evidence.
- FR-S3 Clearly labeled demo sample dataset; never fabricate real suppliers.

### 3.8 Profitability analysis
- FR-E1 Deterministic landed-cost / profit / margin / ROI / break-even calculator with editable assumptions and FX conversion.
- FR-E2 Scenario comparison, saved scenarios (auth), clear separation of verified inputs vs estimates.

### 3.9 Localized marketing
- FR-L1 Localized listings (title, bullets, description), SEO keywords, ad copy, campaign ideas in EN/ZH/ES/FR/DE/AR.
- FR-L2 Deterministic offline templates + optional cached LLM enhancement; labels mode.

### 3.10 Trade intelligence
- FR-T1 Historical import flows and shares, HS mapping with official lookup links.
- FR-T2 Constraints derived from data; never invent tariff rates or legal requirements.

### 3.11 AI research assistant
- FR-A1 Natural-language questions answered from project data with citations/evidence.
- FR-A2 Deterministic grounded intents offline; optional LLM with strict grounding and fallback.

### 3.12 Central orchestrator & reports
- FR-O1 LangGraph orchestrator running the eight agents with per-agent status, duration and error capture.
- FR-O2 Save reports (auth), view them, export professional PDF with charts, sources, assumptions, limitations.

### 3.13 Administration
- FR-AD1 View data sources, record counts, last refresh, refresh worldbank/fx synchronously and comtrade in background.
- FR-AD2 User management (activate/deactivate, role).
- FR-AD3 View model artifacts and LLM configuration; edit non-secret settings.

## 4. Non-functional requirements

- **Data integrity:** no fabricated real-world data; demo datasets flagged; attribution + retrieval timestamps stored.
- **Security:** hashed passwords, JWT, authorization checks, input validation, upload limits, rate limiting, CORS allow-list, no secrets in repo/DB responses.
- **Reproducibility:** scripts download, validate, clean and seed data; training script reproduces metrics and artifacts.
- **Performance:** cached aggregates, in-memory forecast result cache, indexed DB queries; p95 API latency target < 500 ms for non-LLM endpoints.
- **Usability:** professional BI interface, light/dark themes, responsive layouts, EN/ZH localization, accessible controls, loading/empty/error states.
- **Deployability:** Docker Compose (Postgres + backend + frontend) and local venv/npm workflow.
- **Testability:** backend pytest suite, frontend unit tests and end-to-end verification, documented test report.

## 5. Constraints & honest limitations

- UN Comtrade public preview API is rate-limited and annual-only → data is annual import value by HS4, 40 reporters, 2015–2025; monthly seasonality is not modelled.
- Import statistics are a demand proxy, not consumer sales.
- Competitor and supplier datasets are user-provided or clearly labeled demo samples (no authorized marketplace API credentials are available).
- Tariff rates and legal requirements are not included; official portals are linked instead.
- LLM features require a user-supplied DeepSeek-compatible API key; offline mode is the default.
