# Contributing to GlobalPilot AI

Thank you for your interest in GlobalPilot AI (智航跨境). This guide explains how the project is structured, how to set up a development environment, and the conventions we follow.

## Development model

The initial implementation was built by two AI development agents (see `AGENTS.md`):
- **Agent 1** — architecture, backend, data, ML, orchestration, integration and testing (branch `main`).
- **Agent 2** — frontend, dashboards, visualizations, API integration and user documentation (branch `feat/frontend`, developed in the git worktree `.worktrees/frontend` and merged into `main` after review).

`API_CONTRACT.md` is the source of truth for the HTTP interface between frontend and backend. If you change an endpoint, update the contract and the backend tests in the same pull request.

## Repository layout

| Path | Contents |
| --- | --- |
| `backend/app/` | FastAPI application (core, db, models, schemas, services, agents, ml, api) |
| `backend/scripts/` | Data acquisition, preprocessing, model training and database seeding |
| `backend/data/processed/` | Cleaned datasets (committed) |
| `backend/ml/artifacts/` | Trained model artefacts, evaluation report and charts (committed) |
| `backend/alembic/` | Database migrations |
| `backend/tests/` | Pytest unit and integration tests |
| `frontend/` | Next.js + TypeScript + Tailwind + ECharts application |
| `docs/` | Data sources, model evaluation, user guide, test report, demo guide |

## Local setup

### Backend

```bash
cd backend
python -m venv .venv
# Windows: .venv\Scripts\activate      Linux/macOS: source .venv/bin/activate
pip install -r requirements.txt
alembic upgrade head
python scripts/seed.py
uvicorn app.main:app --reload --port 8000
```

To regenerate data or models:

```bash
python scripts/data/download_comtrade.py
python scripts/data/download_worldbank.py
python scripts/data/download_fx.py
python scripts/data/build_dataset.py
python scripts/train_forecast.py
python scripts/seed.py
```

### Frontend

```bash
cd frontend
npm install
cp .env.example .env.local   # NEXT_PUBLIC_API_URL=http://localhost:8000/api/v1
npm run dev
```

## Coding conventions

- **Python:** type hints, Pydantic schemas for all request bodies, deterministic calculations in `app/services/`, agent wrappers in `app/agents/`. Never fabricate data — demo datasets must carry an explicit `demo_sample` flag.
- **TypeScript/React:** strict TypeScript, typed API client in `src/lib/`, reusable components, English/Chinese strings through the i18n layer, loading/empty/error states for every data view.
- **Commits:** descriptive imperative messages with a type prefix, e.g. `feat: add supplier evaluation endpoint`, `fix: correct PDF margin rounding`, `docs: update installation guide`, `test: cover competitor CSV import`.
- **Security:** never commit `.env` files, API keys, passwords, database files, raw private datasets or `node_modules`/`.venv`. Report vulnerabilities privately to the maintainers.

## Tests

```bash
# backend
cd backend && pytest -q

# frontend
cd frontend && npm test && npm run build
```

## Pull requests

1. Create a feature branch from `main`.
2. Keep changes scoped; update `API_CONTRACT.md`, `CHANGELOG.md` and relevant docs when behaviour changes.
3. Add or update tests for your change and make sure the full backend and frontend test suites pass.
4. Never force-push or delete existing work.

## Data ethics

Use only legitimate, publicly accessible or authorized data. Do not add scraped marketplace data, invented suppliers/competitors, invented tariff rates or unverified claims. When adding a data source, document its license, URL, retrieval method and limitations in `docs/DATA_SOURCES.md`.
