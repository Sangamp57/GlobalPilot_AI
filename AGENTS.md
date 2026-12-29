# AGENTS.md — Two-Agent Development Protocol

GlobalPilot AI is built by exactly **two development agents**, both configured with **DeepSeek V4.1 Flash 1214**.

| Agent | Role | Model configuration | Working copy | Branch |
| --- | --- | --- | --- | --- |
| **Agent 1 — Primary development coordinator** | Architecture, requirements, backend, database, data acquisition, ML, multi-agent orchestration, API/security, integration, testing, Git integration | `opencode-go/deepseek-v4.1-flash` ("DeepSeek V4.1 Flash 1214") | `E:\GlobalPilot AI` | `main` |
| **Agent 2 — Background development subagent** | Frontend (Next.js/TS/Tailwind/ECharts), dashboards, visualizations, API integration, responsive design, frontend tests, user documentation | `opencode/deepseek-v4.1-flash-free` ("DeepSeek V4.1 Flash 1214 Free") | `E:\GlobalPilot AI\.worktrees\frontend` (git worktree, inside the project folder) | `feat/frontend` |

Model note: Agent 1 runs on the standard `opencode-go/deepseek-v4.1-flash` model (this is the model the primary session was started with). Agent 2 was explicitly launched with the **free** DeepSeek V4.1 Flash 1214 variant (`opencode/deepseek-v4.1-flash-free`, $0 input/output). No other model or expensive variant is used without user approval. If the free variant is unavailable, Agent 2 falls back to `opencode-go/deepseek-v4.1-flash` only after user approval.

## Coordination rules

1. **Contract first.** `API_CONTRACT.md` and `ARCHITECTURE.md` are written by Agent 1 before parallel work starts. Frontend codes strictly against the contract; backend implements it exactly.
2. **File ownership — no cross-editing.**
   - Agent 1 owns: `backend/**`, `docker-compose.yml`, `README.md`, `AGENTS.md`, `REQUIREMENTS.md`, `ARCHITECTURE.md`, `API_CONTRACT.md`, `TASKS.md`, `PROGRESS.md`, `DECISIONS.md`, `CONTRIBUTING.md`, `CHANGELOG.md`, `docs/DATA_SOURCES.md`, `docs/MODEL_EVALUATION.md`, `docs/TEST_REPORT.md`, `docs/COMPETITION_DEMO.md`, `.github/**`, `.env.example`, `.gitignore`.
   - Agent 2 owns: `frontend/**` (all application code, tests, `Dockerfile`, `package.json`), `docs/USER_GUIDE.md`, `docs/DESIGN_SYSTEM.md`.
   - Base asset `frontend/public/geo/world-countries.geojson` is committed by Agent 1 before the split; ownership transfers to Agent 2 afterwards.
   - Agents never modify each other's files. Contract changes are requested from Agent 1 and recorded in `DECISIONS.md`.
3. **Branches & worktrees.**
   - `main` (integration, always working) ↔ Agent 1.
   - `feat/frontend` ↔ Agent 2 in a separate git worktree at `.worktrees/frontend` (inside the project folder, git-ignored) so both agents can work concurrently without touching each other's working tree. All project folders stay inside `E:\GlobalPilot AI`.
   - Agent 2 commits on `feat/frontend` and pushes the branch; Agent 1 reviews, runs integration tests, merges into `main` (fast-forward or merge commit, never force-push) and pushes `main`.
4. **Milestones.** After each milestone: review diff, secret scan, run tests, fix, commit with a descriptive message, push, integrate, verify remote hash (`git rev-parse HEAD` vs `git ls-remote origin`).
5. **No fabricated data.** Demo datasets must be stored with an explicit `demo_sample` flag and shown as such in the UI. No invented suppliers, competitors, prices, tariffs, accuracy metrics or sources.
6. **Offline-first demo.** The application must work without any paid AI API key (`DEEPSEEK_API_KEY` empty → deterministic offline mode). LLM features are optional enhancements.

## Agent responsibilities at a glance

### Agent 1 (Lead)
- Requirements & architecture docs, API contract, DB schema, Git initialization and branches.
- Backend (FastAPI, SQLAlchemy, Alembic, auth, rate limiting, routers).
- Data acquisition pipeline (UN Comtrade, World Bank, Frankfurter), validation/cleaning, seeding.
- ML training, evaluation, artifacts, runtime forecasting service.
- Eight application agents, LangGraph orchestrator, report synthesis, PDF generation.
- Integration, end-to-end testing, security review, deployment files, final documentation.

### Agent 2 (Frontend)
- Next.js application scaffold, design system (navy/blue/white, light + dark, responsive).
- All pages: Landing, Login/Register, Dashboard, Products, Markets, Forecast, Competitors, Suppliers, Profitability, Marketing Studio, Assistant, Reports, Profile, Admin.
- Typed API client matching `API_CONTRACT.md`, auth handling, i18n (English/Chinese), loading/empty/error states.
- Charts (ECharts), world map, tables, calculators, report preview/PDF download.
- Frontend tests, browser verification, `docs/USER_GUIDE.md`.

## Progress reporting

`PROGRESS.md` and `TASKS.md` are updated after every milestone by Agent 1. `CHANGELOG.md` records user-visible changes. `DECISIONS.md` records architecture decisions with date and rationale.
