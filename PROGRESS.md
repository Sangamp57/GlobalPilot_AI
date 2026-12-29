# PROGRESS.md

> Restartable progress log. If development is interrupted, read this file plus `TASKS.md` and continue from the first unchecked item.

## Current status

- **Milestone:** M7 — Backend, data, ML, agents and API complete and verified; Agent 2 is finalizing the frontend on `feat/frontend`; integration/E2E and final docs next.
- **Branches:** `main` (Agent 1, pushed) · `feat/frontend` worktree at `.worktrees/frontend` (Agent 2)

## Completed

### M0 — Discovery (2026-12-29)
- Verified GitHub repo `Sangamp57/GlobalPilot_AI` was empty; push credentials work through Git Credential Manager.
- Toolchain: git 2.56, Node v26.13, npm 11.20, Python 3.15.2, Docker CLI 29.10 (daemon started later for verification).
- Verified live access: PyPI, World Bank API v2, UN Comtrade public preview API, Frankfurter FX API, ExchangeRate-API open access.
- Comtrade preview constraints discovered: 1 period/request, ≤ 500 records/response, short-term rate limiting → batched + cached downloader.

### M1 — Architecture & contract (2026-12-29)
- Wrote REQUIREMENTS.md, ARCHITECTURE.md, API_CONTRACT.md, AGENTS.md, TASKS.md, PROGRESS.md, DECISIONS.md, `.gitignore`, `.env.example`.
- Base commit `4096e3f` pushed to `main`; worktree `feat/frontend` moved inside the project folder (`.worktrees/frontend`).

### M2 — Data pipeline (2026-12-29)
- Downloaded UN Comtrade: 22/22 batch-years (40 reporters × 20 HS4 × 2015–2025) → 8 720 clean observations, 800 series.
- Downloaded World Bank WDI: 5 720 raw → 5 669 clean observations (13 indicators × 40 countries × 2015–2025).
- FX snapshot: 32 currencies (ECB + ExchangeRate-API fallback, date 2026-12-28).
- `build_dataset.py` produced processed CSVs + `data_quality_report.json` (0 trade rows dropped; 51 missing WB values dropped).
- Fixed falsy-zero bug in partner-code validation (`0 or -1`).

### M3 — ML forecasting (2026-12-29)
- 14 leakage-safe features; 5 models; chronological splits.
- XGBoost selected on validation WAPE (12.791 % vs naive 13.057 %); test WAPE 13.851 % vs naive 14.585 %, best MAE/RMSE on both splits.
- Artefacts saved (3 XGBoost models, predictions, residual quantiles) + evaluation report + 4 charts. `docs/MODEL_EVALUATION.md` written.

### M4 — Backend services, agents & API (2026-12-29)
- ORM models (18 tables), Pydantic schemas, FX, scoring, forecasting, profitability, competitor, supplier, marketing (6 languages), LLM client (optional, cached, offline fallback), grounded assistant, 8 agents, LangGraph orchestrator, PDF reports (ReportLab + matplotlib + CJK font).
- 15 routers + `/health`; auth (bcrypt + JWT), rate limiter, ownership checks, CSV import/export, admin panel endpoints.
- Seed script: 20 products, 40 countries, 8 720 trade rows, 5 669 indicators, 32 FX rates, 80 demo suppliers, 80 demo competitors, 3 ML model rows, 760 baseline market scores, demo + admin accounts.
- Smoke test (~100 checks) passed after fixing assistant intent/country-code bugs, orchestrator research-assistant key error, profitability rounding consistency, unsupported-currency validation.

### M5 — Tests, migrations, deployment files (2026-12-29)
- Alembic initial migration (`0001_initial_schema.py`): upgrade/downgrade/check verified on SQLite **and PostgreSQL 16** (Docker container `gp-pg`), including seed idempotency and full API flow on PostgreSQL.
- Pytest: **53 passed** (unit + integration). Pinned requirements + lock file; backend Dockerfile; docker-compose.yml validated (`docker compose config`); Docker image build in progress/verified below.

### M6 — Documentation set (2026-12-29)
- docs/DATA_SOURCES.md, docs/MODEL_EVALUATION.md, docs/COMPETITION_DEMO.md, CONTRIBUTING.md, CHANGELOG.md; API_CONTRACT.md clarifications; TASKS/PROGRESS/DECISIONS updated.

## Next up
- Agent 2: finish frontend, tests, build, commit/push `feat/frontend`, write `docs/USER_GUIDE.md` + `docs/DESIGN_SYSTEM.md`.
- Agent 1: review & merge `feat/frontend`, run full-stack E2E with Playwright (screenshots), fix issues, final README, TEST_REPORT, final clean-install verification, final commit & push.
