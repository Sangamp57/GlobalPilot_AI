# Changelog

All notable changes to GlobalPilot AI are documented here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project uses semantic versioning for milestones.

## [1.0.0] — 2026-12-29

### Added

**Architecture & process**
- Shared specification set: `REQUIREMENTS.md`, `ARCHITECTURE.md`, `API_CONTRACT.md`, `AGENTS.md`, `TASKS.md`, `PROGRESS.md`, `DECISIONS.md`.
- Contract-first workflow: backend, data and ML integrated on `main`; frontend developed on `feat/frontend` and merged in `d846c2c` after review and integration testing.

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
- 17 routers: auth, projects, products/discovery, countries, FX, dashboard, markets, trade, forecast, competitors, suppliers, profitability, marketing, assistant, agents/reports/admin.
- Eight specialized agents (product discovery, market intelligence, demand forecasting, competitor analysis, supplier evaluation, profitability analysis, localized marketing, trade intelligence) coordinated by a LangGraph orchestrator producing full business-intelligence reports with executive summary, prioritized recommendations, assumptions, limitations and sources.
- Deterministic market opportunity scoring (six weighted components), product opportunity ranking, supplier scoring, competitor positioning, profitability/break-even calculator, six-language localized marketing templates (en/zh/es/fr/de/ar) and grounded offline research assistant; optional DeepSeek-compatible LLM client with database caching and safe offline fallback.
- ReportLab PDF reports with embedded matplotlib charts and CJK font support.
- Admin endpoints for data-source refresh, user management, model/LLM configuration and non-secret settings.

**Database & deployment**
- SQLAlchemy 2.0 schema with 18 tables, constraints, indexes and relationships; Alembic initial migration tested on SQLite and PostgreSQL 16.
- Pinned dependencies (`requirements.txt`, `requirements.lock.txt`), backend `Dockerfile`, `docker-compose.yml` (PostgreSQL + backend + frontend), `.env.example`.

**Documentation & diagrams**
- 12 Mermaid diagrams in `docs/diagrams/` (`.mmd` sources, rendered `.svg` and `.png`, `README.md` index, `render.mjs` helper and shared theme config): system architecture, multi-agent architecture, data pipeline, ML workflow, entity relationship diagram, user activity, report sequence, authentication sequence, deployment architecture, market recommendation workflow, system context and application modules.
- `docs/DATABASE.md` documenting all 18 tables, keys, constraints, indexes and relationships.
- Restructured `README.md` (15 sections, key diagrams embedded) and `CONTRIBUTING.md` (development environment, branch naming, coding standards, testing, commits, pull requests, issues, security and data handling); diagrams embedded in `ARCHITECTURE.md`, `docs/DATA_SOURCES.md`, `docs/MODEL_EVALUATION.md` and `docs/USER_GUIDE.md`.

**Testing**
- Backend pytest suite grown to **62 tests** (unit + integration incl. mocked optional-LLM client, caching, offline fallback, rate limiting, ownership, reports/PDF, admin, FX upsert).
- Frontend Vitest suite: **58 tests** (format, utils, i18n, API client); `typecheck`, `lint`, production build verified.
- Playwright end-to-end suite (`e2e/run-e2e.mjs`): **18/18 steps** against the running stack (CSV + PDF downloads, dark/Chinese mode, admin console, mobile viewport), executed against both the local dev stack and the Docker Compose production stack; 31 screenshots in `docs/screenshots/`.
- PostgreSQL 16 verification: Alembic migration, idempotent seed, API flows, PDF, backend container health, full Compose stack (`db` + `backend` + `frontend`).
- Live admin data-source refresh verified against upstream APIs (`worldbank` 5 669 rows, `fx` 32 rows).

**Frontend** *(merged from `feat/frontend` in `d846c2c`; see `frontend/` and `docs/USER_GUIDE.md`)*
- Next.js 16.5.3 + React 19 + TypeScript + Tailwind v4 + ECharts 6 application with landing, auth, dashboard, product discovery, market comparison, forecasting, competitor/supplier analysis, profitability calculator, marketing studio, research assistant, reports, profile and admin pages (15 pages); shared report renderer; light/dark themes; English/Chinese localization; responsive mobile navigation; loading/empty/error states.

### Fixed
- Rate limiting no longer trusts a client-supplied `X-Forwarded-For` unless `TRUST_PROXY_HEADERS=true` (prevents limit bypass by header spoofing).
- Admin FX refresh referenced an undefined `build_fx()` helper (found by live refresh test); replaced with a tested `_upsert_fx_rows` routine.
- GitHub Actions: frontend job failed on `b96745f` because `frontend/package-lock.json` was not yet on `main`; resolved by merging `feat/frontend` and upgrading workflow actions to `checkout@v7`, `setup-node@v7`, `setup-python@v7`. Run `52528046324` on `722801a` is green.
- Assistant intent detection: pricing questions containing “duty” are treated as profitability calculations; country codes no longer match ordinary words (e.g. “are” vs ARE); “which product …” maps to product discovery.

### Changed
- `POST /agents/report` lists exactly 9 `agent_runs` (orchestrator + 8 agents); the optional research question is an orchestrator service call.
- Optional-auth endpoints treat invalid/expired tokens as anonymous report previews (documented in `API_CONTRACT.md`).
- Profitability monthly/order totals derive from rounded per-unit values; unsupported currencies return 400 even with a manual exchange rate.
