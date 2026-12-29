# TASKS.md — Work Breakdown & Status

Legend: `[ ]` todo · `[~]` in progress · `[x]` done · `[!]` blocked

## Phase 1 — Research, requirements & architecture (Agent 1)
- [x] T1.1 Inspect local folder, GitHub repo, toolchain and data-source reachability
- [x] T1.2 Verify model configuration for both agents (DeepSeek V4.1 Flash 1214)
- [x] T1.3 Write REQUIREMENTS.md, ARCHITECTURE.md, API_CONTRACT.md, AGENTS.md
- [x] T1.4 Define database schema and file ownership

## Phase 2 — Git & scaffolding (Agent 1 + Agent 2)
- [x] T2.1 `git init -b main`, remote origin, local identity
- [x] T2.2 Base commit with docs/contract/map asset
- [x] T2.3 Worktree + branch `feat/frontend` for Agent 2, launch subagent
- [ ] T2.4 Backend scaffold + requirements + venv
- [ ] T2.5 Frontend scaffold (Agent 2)

## Phase 3 — Backend, auth, database (Agent 1)
- [ ] T3.1 Config, DB session, ORM models
- [ ] T3.2 Alembic initial migration (SQLite + Postgres compatible)
- [ ] T3.3 Security (bcrypt, JWT), rate limiter, deps
- [ ] T3.4 Auth, users, projects routers
- [ ] T3.5 Reference, FX, dashboard routers
- [ ] T3.6 Reference seed data (20 products, 40 markets)

## Phase 4 — Data acquisition & preprocessing (Agent 1)
- [ ] T4.1 UN Comtrade downloader (18+22 reporters × 20 HS4 × 2015–2025, cached, throttled)
- [ ] T4.2 World Bank downloader (macro indicators + country metadata)
- [ ] T4.3 FX downloader (Frankfurter)
- [ ] T4.4 build_dataset.py: validation, cleaning, dedupe, normalization, quality report
- [ ] T4.5 seed.py: idempotent DB load + data source registry + demo accounts + demo datasets

## Phase 5 — ML training & evaluation (Agent 1)
- [ ] T5.1 Feature engineering (lags, growth, rolling stats) with leakage-safe chronology
- [ ] T5.2 Candidate models: naive, seasonal_naive, moving_average, linear_trend, xgboost
- [ ] T5.3 Chronological train/validation/test evaluation, MAE/RMSE/WAPE, artifacts
- [ ] T5.4 Runtime forecasting service + uncertainty + backtest + CSV export
- [ ] T5.5 docs/MODEL_EVALUATION.md with genuine results

## Phase 6 — Agents & orchestrator (Agent 1)
- [ ] T6.1 Scoring services: market opportunity, product discovery, supplier, competitor
- [ ] T6.2 Profitability service
- [ ] T6.3 Localized marketing generator (6 languages, offline + optional LLM)
- [ ] T6.4 LLM client (DeepSeek-compatible), cache, offline fallback
- [ ] T6.5 Research assistant (grounded offline intents + LLM)
- [ ] T6.6 Eight agent modules with schemas, validation, sources, execution logging
- [ ] T6.7 LangGraph orchestrator + report synthesis
- [ ] T6.8 PDF report generator (ReportLab + matplotlib)
- [ ] T6.9 Agents, reports, admin routers

## Phase 7 — Frontend (Agent 2)
- [ ] T7.1 Next.js + TS + Tailwind scaffold, design tokens, layout shell, themes
- [ ] T7.2 i18n (en/zh), API client, auth store
- [ ] T7.3 Landing, Login, Register
- [ ] T7.4 Dashboard (KPIs, world map, trends, opportunities, agent activity)
- [ ] T7.5 Products, Markets, Forecast pages
- [ ] T7.6 Competitors, Suppliers, Profitability pages
- [ ] T7.7 Marketing Studio, Assistant, Reports, Profile, Admin pages
- [ ] T7.8 Frontend tests + build

## Phase 8 — Integration (Agent 1 + Agent 2)
- [ ] T8.1 Run backend + frontend together, verify each page against live API
- [ ] T8.2 Fix contract drift and runtime errors
- [ ] T8.3 Merge `feat/frontend` into `main`

## Phase 9 — Security, performance, testing (Agent 1)
- [ ] T9.1 Backend unit + integration tests (pytest)
- [ ] T9.2 End-to-end browser verification (Playwright) + screenshots
- [ ] T9.3 Security review (secrets, authz, rate limits, uploads)
- [ ] T9.4 docs/TEST_REPORT.md with actual results

## Phase 10 — Deployment, docs, demo (Agent 1 + Agent 2)
- [ ] T10.1 Dockerfiles + docker-compose.yml (validate config)
- [ ] T10.2 README.md, DATA_SOURCES.md, USER_GUIDE.md, COMPETITION_DEMO.md, CONTRIBUTING.md, CHANGELOG.md
- [ ] T10.3 Final review, secret scan, commit, push, verify remote hashes
