# GlobalPilot AI — Diagram Index

This folder contains the editable Mermaid sources (`.mmd`) and rendered `.svg` / `.png` versions of the system diagrams. Every diagram was drawn from the actual implementation (`backend/app`, `backend/scripts`, `frontend/src`, `docker-compose.yml`) and validated with `@mermaid-js/mermaid-cli` (Mermaid v11).

| # | Diagram | Type | Source | Rendered | Primary location |
| ---: | --- | --- | --- | --- | --- |
| 01 | System Architecture | `flowchart TB` | [`01-system-architecture.mmd`](01-system-architecture.mmd) | [SVG](01-system-architecture.svg) · [PNG](01-system-architecture.png) | `README.md` §4, `ARCHITECTURE.md` §1 |
| 02 | Multi-Agent Architecture (LangGraph orchestrator + 8 runtime agents) | `flowchart TB` | [`02-multi-agent-architecture.mmd`](02-multi-agent-architecture.mmd) | [SVG](02-multi-agent-architecture.svg) · [PNG](02-multi-agent-architecture.png) | `README.md` §5, `ARCHITECTURE.md` §6 |
| 03 | Data Processing Pipeline | `flowchart LR` | [`03-data-processing-pipeline.mmd`](03-data-processing-pipeline.mmd) | [SVG](03-data-processing-pipeline.svg) · [PNG](03-data-processing-pipeline.png) | `docs/DATA_SOURCES.md` §3 |
| 04 | Machine Learning Workflow | `flowchart LR` | [`04-ml-workflow.mmd`](04-ml-workflow.mmd) | [SVG](04-ml-workflow.svg) · [PNG](04-ml-workflow.png) | `docs/MODEL_EVALUATION.md` §3 |
| 05 | Entity Relationship Diagram (18 tables) | `erDiagram` | [`05-er-diagram.mmd`](05-er-diagram.mmd) | [SVG](05-er-diagram.svg) · [PNG](05-er-diagram.png) | `docs/DATABASE.md` |
| 06 | User Activity Diagram | `flowchart TB` | [`06-user-activity.mmd`](06-user-activity.mmd) | [SVG](06-user-activity.svg) · [PNG](06-user-activity.png) | `docs/USER_GUIDE.md` §2 |
| 07 | Business Report Sequence Diagram | `sequenceDiagram` | [`07-report-sequence.mmd`](07-report-sequence.mmd) | [SVG](07-report-sequence.svg) · [PNG](07-report-sequence.png) | `ARCHITECTURE.md` §3 |
| 08 | Authentication Sequence Diagram | `sequenceDiagram` | [`08-authentication-sequence.mmd`](08-authentication-sequence.mmd) | [SVG](08-authentication-sequence.svg) · [PNG](08-authentication-sequence.png) | `ARCHITECTURE.md` §7 |
| 09 | Deployment Architecture (Docker Compose) | `flowchart TB` | [`09-deployment-architecture.mmd`](09-deployment-architecture.mmd) | [SVG](09-deployment-architecture.svg) · [PNG](09-deployment-architecture.png) | `ARCHITECTURE.md` §8 |
| 10 | Market Recommendation Workflow | `flowchart LR` | [`10-market-recommendation-workflow.mmd`](10-market-recommendation-workflow.mmd) | [SVG](10-market-recommendation-workflow.svg) · [PNG](10-market-recommendation-workflow.png) | `ARCHITECTURE.md` §4 |
| 11 | System Context Diagram | `flowchart LR` | [`11-system-context.mmd`](11-system-context.mmd) | [SVG](11-system-context.svg) · [PNG](11-system-context.png) | `ARCHITECTURE.md` §1 |
| 12 | Application Module Diagram | `flowchart TB` | [`12-application-modules.mmd`](12-application-modules.mmd) | [SVG](12-application-modules.svg) · [PNG](12-application-modules.png) | `ARCHITECTURE.md` §2 |

## Reading notes

- **01 System Architecture** shows how the Next.js frontend, FastAPI backend, deterministic services, LangGraph orchestrator, trained model artefacts, database and external data sources connect.
- **02 Multi-Agent Architecture** shows the execution order of the eight runtime agents, the data dependencies between them (for example the target market selected by Market Intelligence feeds Forecasting, Trade Intelligence and Localized Marketing) and the synthesis step that produces the report. Agent failures are isolated: the failed node is recorded, dependent nodes are skipped and the report status becomes `partial`.
- **03 Data Processing Pipeline** covers acquisition from UN Comtrade, the World Bank and FX sources, the raw JSON cache, validation and cleaning in `build_dataset.py`, the committed processed datasets and their downstream use (seed, ML training, analytics and admin refresh).
- **04 Machine Learning Workflow** covers the 14 leakage-safe features, chronological splits (train ≤ 2021 / validation 2022–2023, train ≤ 2023 / test 2024–2025, train ≤ 2025 / production), the five candidate models, selection on validation WAPE and the saved artefacts used at inference time.
- **05 Entity Relationship Diagram** reflects `backend/app/models/models.py` (18 tables). Five tables are standalone reference or cache tables without foreign keys: `fx_rates`, `data_sources`, `ai_cache`, `app_settings`, `ml_models`. Two columns hold ISO3 codes without a foreign-key constraint by design (`suppliers.country_code`, `ai_reports.country_code`); the diagram labels them accordingly. See `docs/DATABASE.md` for details.
- **06 User Activity Diagram** follows the two access modes: public exploration without an account and the signed-in workspace (datasets, saved scenarios/projects, reports and PDF export, admin console for administrators).
- **07 Business Report Sequence Diagram** and **08 Authentication Sequence Diagram** show the actual request flows of `POST /api/v1/agents/report`, `GET /api/v1/reports/{id}/pdf` and the `/api/v1/auth/*` endpoints (bcrypt cost 12, HS256 JWT, 720-minute default expiry, 30 requests/minute rate limit on auth routes).
- **09 Deployment Architecture** matches `docker-compose.yml`: `db` (PostgreSQL 16, healthcheck `pg_isready`, named volume `pgdata`), `backend` (migrations + seed + uvicorn on port 8000, healthcheck `curl /health`) and `frontend` (Next.js production server on port 3000).
- **10 Market Recommendation Workflow** follows the scoring code in `app/services/scoring.py` (eligibility rules, six components, normalization, weighted score, grades) and how the resulting target market feeds forecasting, trade intelligence and the report.
- **11 System Context Diagram** shows the people, the system and the external data/LLM services. Only legitimate public data sources are used; demo supplier and competitor records are fictional and labeled.
- **12 Application Module Diagram** maps the frontend modules (`frontend/src`) to the backend modules (`backend/app`) through the typed API client.

## Editing and regenerating

1. Edit the relevant `.mmd` file. Keep diagrams inside GitHub-compatible Mermaid syntax (the same code blocks are rendered on GitHub in light and dark themes using GitHub's own theme).
2. Validate and re-render the SVG/PNG files:

   ```bash
   npm install --no-save @mermaid-js/mermaid-cli   # once; requires Node 20+ and Chrome/Chromium
   node docs/diagrams/render.mjs                   # or: node docs/diagrams/render.mjs 01 05
   ```

   Set `CHROME_PATH` if Chrome is not installed in a standard location. The renderer uses `docs/diagrams/mermaid.config.json` for consistent colors and writes white-background SVG and PNG files so they stay readable in dark mode.
3. Update the table above if a diagram is added, renamed or moved.
4. All `.mmd` files were validated on 2026-12-29: 12/12 rendered successfully with `@mermaid-js/mermaid-cli` (see `docs/TEST_REPORT.md`).
