# Changelog

All notable changes to GlobalPilot AI are documented here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project uses semantic versioning for milestones.

## [1.0.0] — 2026-12-29

### Added

**Architecture & process**
- Shared specification set: `REQUIREMENTS.md`, `ARCHITECTURE.md`, `API_CONTRACT.md`, `AGENTS.md`, `TASKS.md`, `PROGRESS.md`, `DECISIONS.md`.
- Two-agent workflow: Agent 1 on `main`, Agent 2 on `feat/frontend` in the git worktree `.worktrees/frontend`, merged after integration testing.

**Data pipeline**
- UN Comtrade public-preview downloader (20 HS4 products × 40 markets × 2015–2025, 22 throttled and cached requests) → 8 720 annual import observations.
- World Bank WDI downloader (13 indicators, 40 economies, 2015–2025) → 5 669 observations.
- FX snapshot downloader (Frankfurter/ECB + ExchangeRate-API fallback) → 32 currencies.
- `build_dataset.py` with validation, deduplication, missing-value treatment and `data_quality_report.json`.
- Idempotent `scripts/seed.py` loading reference data, demo accounts, clearly labeled `demo_sample` supplier/competitor datasets, ML model registry and baseline market scores.

**Machine learning**
- Trained and evaluated five forecasting models (naive, seasonal naive, moving average, log-linear trend, pooled XGBoost) with chronological splits (train ≤ 2021, validation 2022–2023, test 2024–2025).
- XGBoost selected on validation WAPE: 12.791 % validation / 13.851 % test (naive: 13.057 % / 14.585 %).
- Saved model artefacts (`forecast_artifacts.joblib`), evaluation report, feature importance and charts; runtime forecasting service with backtests, 90 % residual-based intervals, recursive multi-step forecasts and CSV export.

**Backend (FastAPI)**
- JWT authentication (bcrypt hashing), profile management, role-based access, ownership checks, in-memory rate limiting, CORS allow-list, input validation.
- 15 routers: auth, projects, products/discovery, countries, FX, dashboard, markets, trade, forecast, competitors, suppliers, profitability, marketing, assistant, agents/reports/admin.
- Eight specialized agents (product discovery, market intelligence, demand forecasting, competitor analysis, supplier evaluation, profitability analysis, localized marketing, trade intelligence) coordinated by a LangGraph orchestrator producing full business-intelligence reports with executive summary, prioritized recommendations, assumptions, limitations and sources.
- Deterministic market opportunity scoring (six weighted components), product opportunity ranking, supplier scoring, competitor positioning, profitability/break-even calculator, six-language localized marketing templates (en/zh/es/fr/de/ar) and grounded offline research assistant; optional DeepSeek-compatible LLM client with database caching and safe offline fallback.
- ReportLab PDF reports with embedded matplotlib charts and CJK font support.
- Admin endpoints for data-source refresh, user management, model/LLM configuration and non-secret settings.

**Database & deployment**
- SQLAlchemy 2.0 schema with 18 tables, constraints, indexes and relationships; Alembic initial migration tested on SQLite and PostgreSQL 16.
- Pinned dependencies (`requirements.txt`, `requirements.lock.txt`), backend `Dockerfile`, `docker-compose.yml` (PostgreSQL + backend + frontend), `.env.example`.

**Testing**
- 53 backend pytest tests (unit + integration) covering security, services, reference/trade/forecast APIs, auth/projects/datasets, reports/PDF and admin.

**Frontend** *(see `frontend/` and `docs/USER_GUIDE.md`)*
- Next.js + TypeScript + Tailwind + ECharts application with landing, auth, dashboard, product discovery, market comparison, forecasting, competitor/supplier analysis, profitability calculator, marketing studio, research assistant, reports, profile and admin pages; light/dark themes; English/Chinese localization.
