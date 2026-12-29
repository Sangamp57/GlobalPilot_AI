# TASKS.md — Work Breakdown & Status

Legend: `[ ]` todo · `[~]` in progress · `[x]` done · `[!]` blocked

## Phase 1 — Research, requirements & architecture
- [x] T1.1 Inspect local folder, GitHub repo, toolchain and data-source reachability
- [x] T1.2 Verify data-source availability and API constraints (UN Comtrade preview limits, World Bank, FX)
- [x] T1.3 Write REQUIREMENTS.md, ARCHITECTURE.md, API_CONTRACT.md, AGENTS.md
- [x] T1.4 Define database schema and module boundaries

## Phase 2 — Git & scaffolding
- [x] T2.1 `git init -b main`, remote origin, identity
- [x] T2.2 Base commit with docs/contract/map asset (pushed)
- [x] T2.3 Feature branch `feat/frontend` with git worktree inside the project folder (`.worktrees/frontend`)
- [x] T2.4 Backend scaffold + pinned requirements + virtual environment
- [x] T2.5 Frontend scaffold (commit `de0de55` pushed on `feat/frontend`)

## Phase 3 — Backend, auth, database
- [x] T3.1 Config, DB session, ORM models (18 tables)
- [x] T3.2 Alembic initial migration (verified on SQLite and PostgreSQL 16)
- [x] T3.3 Security (bcrypt, JWT), rate limiter (spoof-resistant XFF), deps
- [x] T3.4 Auth, users, projects routers
- [x] T3.5 Reference, FX, dashboard routers
- [x] T3.6 Reference seed data (20 products, 40 markets)

## Phase 4 — Data acquisition & preprocessing
- [x] T4.1 UN Comtrade downloader (22 batch-years cached, 8 720 observations)
- [x] T4.2 World Bank downloader (13 indicators × 40 economies, 5 669 observations)
- [x] T4.3 FX downloader (32 currencies: ECB + ExchangeRate-API fallback)
- [x] T4.4 build_dataset.py: validation, cleaning, dedupe, normalization, quality report
- [x] T4.5 seed.py: idempotent DB load + data source registry + demo accounts + labeled demo datasets

## Phase 5 — ML training & evaluation
- [x] T5.1 Feature engineering (14 leakage-safe lag/momentum/rolling features)
- [x] T5.2 Candidate models: naive, seasonal_naive, moving_average, linear_trend, xgboost
- [x] T5.3 Chronological train/validation/test evaluation, MAE/RMSE/WAPE, artifacts (XGBoost selected: 12.791 % val / 13.851 % test WAPE)
- [x] T5.4 Runtime forecasting service + uncertainty + backtest + CSV export
- [x] T5.5 docs/MODEL_EVALUATION.md with genuine results

## Phase 6 — Runtime agents & orchestrator
- [x] T6.1 Scoring services: market opportunity, product discovery, supplier, competitor
- [x] T6.2 Profitability service
- [x] T6.3 Localized marketing generator (6 languages, offline + optional LLM)
- [x] T6.4 LLM client (DeepSeek-compatible), cache, offline fallback
- [x] T6.5 Research assistant (grounded offline intents + LLM)
- [x] T6.6 Eight agent modules with schemas, validation, sources, execution logging
- [x] T6.7 LangGraph orchestrator + report synthesis (9 agent_runs incl. orchestrator)
- [x] T6.8 PDF report generator (ReportLab + matplotlib + CJK font)
- [x] T6.9 Agents, reports, admin routers

## Phase 7 — Frontend (`feat/frontend`)
- [x] T7.1 Next.js + TS + Tailwind scaffold, design tokens, layout shell, themes
- [x] T7.2 i18n (en/zh), API client, auth store
- [x] T7.3 Landing, Login, Register
- [x] T7.4 Dashboard (KPIs, world map, trends, opportunities, agent activity, projects workspace)
- [x] T7.5 Products, Markets, Forecast pages
- [x] T7.6 Competitors, Suppliers, Profitability pages
- [x] T7.7 Marketing Studio, Assistant, Reports, Profile, Admin pages
- [x] T7.8 Frontend tests (58) + build + lint + USER_GUIDE.md + DESIGN_SYSTEM.md

## Phase 8 — Integration
- [x] T8.1 Merge `feat/frontend` into `main` (`d846c2c`), verified tests + build on merged `main`
- [x] T8.2 Run backend + frontend together, verify every page against live API (Playwright E2E 18/18)
- [x] T8.3 Fix contract drift and runtime errors (admin FX live-refresh bug, E2E selectors)

## Phase 9 — Security, performance, testing
- [x] T9.1 Backend unit + integration tests (62 passed)
- [x] T9.1b PostgreSQL 16 functional verification (migration, seed idempotency, API flows, PDF)
- [x] T9.2 End-to-end browser verification (Playwright 18/18 locally and on Docker Compose stack) + 31 screenshots
- [x] T9.3 Security review (secrets, authz, rate limits, uploads, proxy headers) + live admin refresh check
- [x] T9.4 docs/TEST_REPORT.md with actual results

## Phase 10 — Deployment, documentation & demo
- [x] T10.1 Dockerfiles + docker-compose.yml built and verified (Postgres 16 + backend + frontend healthy)
- [x] T10.2 README.md, DATA_SOURCES.md, MODEL_EVALUATION.md, COMPETITION_DEMO.md, USER_GUIDE.md, DESIGN_SYSTEM.md, TEST_REPORT.md, CONTRIBUTING.md, CHANGELOG.md
- [x] T10.3 GitHub Actions CI fixed and green (run 52528046324 on `722801a`); final commit, push, remote hash verification
