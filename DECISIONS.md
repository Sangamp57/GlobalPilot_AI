# DECISIONS.md — Architecture Decision Log

| # | Date | Decision | Rationale / Alternatives |
| --- | --- | --- | --- |
| D-001 | 2026-12-29 | Two agents: Agent 1 (lead, `opencode-go/deepseek-v4.1-flash`) and Agent 2 (frontend subagent, free variant `opencode/deepseek-v4.1-flash-free`), both DeepSeek V4.1 Flash 1214 | User requirement; free DeepSeek variant used for the subagent because it is available and costs $0. Agent 1 stays on the standard variant of the same model because a running session cannot switch its own model. |
| D-002 | 2026-12-29 | Parallel development via git worktrees: `main` in `E:\GlobalPilot AI` (Agent 1), `feat/frontend` in `E:\GlobalPilot-AI-frontend` (Agent 2) | Prevents concurrent working-tree conflicts; contract file defines the boundary. |
| D-003 | 2026-12-29 | Contract-first development with `API_CONTRACT.md` | Lets frontend and backend progress concurrently without blocking on each other. |
| D-004 | 2026-12-29 | Trade data from UN Comtrade public preview API (HS4, annual, 2015–2025, 40 reporters in two batches) | Legitimate, free, no key; preview limits: 1 period per request, 500 records, rate limit → cached + throttled downloader. Alternative: WITS API (slower, bulk downloads) or Comtrade bulk files (large). |
| D-005 | 2026-12-29 | Macro data from World Bank Indicators API v2; FX from Frankfurter (ECB reference rates) | Both free, no key, stable, attributable. FX snapshot cached in DB so the app works offline. |
| D-006 | 2026-12-29 | Database: PostgreSQL via Docker Compose; SQLite default for local dev/tests | Zero-setup local demo while keeping Postgres-compatible SQLAlchemy/Alembic schema. Generic `JSON` columns instead of Postgres-only types. |
| D-007 | 2026-12-29 | Forecasting target = annual import value (USD) per (product, market); models naive, seasonal naive (lag 2), moving average (3), linear trend, XGBoost on log-value lag features | Imports are the best openly available demand proxy. Pooled XGBoost suits short annual panels; simple baselines keep results honest. |
| D-008 | 2026-12-29 | Chronological split: train ≤ 2021, validation 2022–2023, test 2024–2025; model selection on validation WAPE | Prevents leakage and overfitting to the test period. |
| D-009 | 2026-12-29 | LLM usage limited to Localized Marketing and Research Assistant, optional and cached; all scores, forecasts, profitability and PDF content computed deterministically in Python | Cost optimization, reproducibility, no fabricated numbers from an LLM. |
| D-010 | 2026-12-29 | Offline demo mode as the default; LLM enabled only if `DEEPSEEK_API_KEY` is set and `LLM_ENABLED=true` | Competition demo must work without paid APIs or network. |
| D-011 | 2026-12-29 | Demo suppliers/competitors stored with `demo_sample` flag; never presented as real companies | Requirement: never fabricate real suppliers/competitors; keeps demo workflows usable. |
| D-012 | 2026-12-29 | Tariffs: no rate data; provide links to official WCO / WTO / EU TARIC / US HTS / China Customs portals | Never invent tariff rates or legal requirements. |
| D-013 | 2026-12-29 | In-memory sliding-window rate limiter, no Redis dependency | Single-process deployment for competition; zero external dependencies; documented limitation for multi-worker scaling. |
| D-014 | 2026-12-29 | PDF via ReportLab + matplotlib PNG charts | Both installed/available as wheels; no headless browser needed on the backend; reproducible. |
