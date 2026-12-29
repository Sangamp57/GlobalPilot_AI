# Contributing to GlobalPilot AI

Thank you for considering a contribution to GlobalPilot AI (智航跨境). This guide describes the development environment, conventions and review process used by Team Newton. Please read it before opening an issue or pull request.

## 1. Development environment

### Prerequisites

- **Python 3.13+** (3.15 verified locally), Node.js 22+ and npm, Git.
- **Docker Desktop / Docker Engine** with Compose v2 (optional, for the full containerized stack).
- Google Chrome or Chromium only if you run the Playwright end-to-end suite.

### Backend setup

```bash
cd backend
python -m venv .venv
# Windows: .venv\Scripts\activate      Linux/macOS: source .venv/bin/activate
pip install -r requirements.txt
alembic upgrade head
python scripts/seed.py
uvicorn app.main:app --reload --port 8000
```

### Frontend setup

```bash
cd frontend
cp .env.example .env.local     # NEXT_PUBLIC_API_URL=http://localhost:8000/api/v1
npm install
npm run dev                    # http://localhost:3000
```

### Full stack with Docker Compose

```bash
cp .env.example .env
docker compose up -d --build   # frontend :3000, backend :8000, PostgreSQL :5432
```

Demo accounts and environment variables are listed in `README.md` and `.env.example`. Never commit a real `.env` file.

## 2. Repository structure

| Path | Contents |
| --- | --- |
| `backend/app/` | FastAPI application: `core/` (settings, security, rate limiting), `db/`, `models/`, `schemas/`, `api/v1/` routers, `services/` (deterministic business logic), `agents/` (eight runtime agents and the LangGraph orchestrator), `ml/` (training and evaluation) |
| `backend/scripts/` | Data acquisition (`data/`), dataset building, model training and database seeding |
| `backend/alembic/` | Database migrations |
| `backend/tests/` | Pytest unit and integration tests |
| `backend/data/processed/`, `backend/ml/artifacts/` | Committed cleaned datasets, trained model artefacts and evaluation outputs |
| `frontend/src/` | Next.js App Router pages, components, typed API client, i18n dictionary and tests |
| `e2e/` | Playwright browser verification suite |
| `docs/` | Diagrams, screenshots, user guide, design system, data sources, model evaluation, testing and competition guide |
| `API_CONTRACT.md`, `ARCHITECTURE.md`, `AGENTS.md` | API specification, system architecture and runtime agent documentation |

## 3. Branch naming conventions

`main` is the integration branch and must stay in a releasable state. Create a short-lived branch for each change:

| Type | Pattern | Example |
| --- | --- | --- |
| Feature | `feat/<scope>` | `feat/forecast-export` |
| Bug fix | `fix/<scope>` | `fix/supplier-csv-validation` |
| Documentation | `docs/<scope>` | `docs/architecture-diagrams` |
| Tests | `test/<scope>` | `test/competitor-analysis` |
| Refactor / chore | `refactor/<scope>`, `chore/<scope>` | `chore/upgrade-dependencies` |

Use lowercase words separated by hyphens. Rebase on `main` before requesting review and avoid unrelated changes in the same branch.

## 4. Coding standards

### Python (backend)

- Follow PEP 8 with type hints on public functions; keep lines readable (≈ 120 characters).
- Validate request bodies with Pydantic schemas in `backend/app/schemas/api.py`.
- Keep deterministic business logic in `backend/app/services/`; agent modules in `backend/app/agents/` stay thin wrappers that return an `AgentResult` with `output`, `sources` and `summary` (see `AGENTS.md`).
- Never invent data: demo datasets must carry an explicit `demo_sample` flag, tariffs are only linked through official portals, and optional LLM output must be cached and safely fall back to deterministic output.
- New API changes require an update to `API_CONTRACT.md`, backend tests and the frontend API client.
- Database changes require an Alembic migration (`alembic revision --autogenerate -m "<description>"`) tested with `alembic upgrade head` and `alembic check`.

### TypeScript / React (frontend)

- Strict TypeScript; no implicit `any`.
- Call the backend through `frontend/src/lib/api.ts`; keep response types in `src/lib/types.ts` aligned with `API_CONTRACT.md`.
- All user-facing strings go through the i18n layer (`src/lib/i18n.ts`, English and Simplified Chinese).
- Every data view needs loading, empty and error states with retry; charts must be responsive and readable in light and dark themes.
- Prefer the shared UI primitives in `src/components/ui.tsx` and existing layout components over one-off styles.

### Documentation and diagrams

- Write in clear, professional English and keep instructions verified against the actual code.
- Mermaid sources live in `docs/diagrams/*.mmd`; edit the `.mmd` file and regenerate the `.svg` / `.png` renders with `node docs/diagrams/render.mjs` before committing.

## 5. Testing requirements

Run the relevant checks before opening a pull request; all of them must pass:

```bash
# Backend — unit and integration tests (fresh migrated SQLite database + seed)
cd backend && python -m pytest -q

# Frontend — unit tests, type check, lint and production build
cd frontend && npm test && npm run typecheck && npm run lint && npm run build

# End-to-end — Playwright against a running stack on :3000 and :8000
cd e2e && npm install && npm test
```

- Add or update tests for every behavior change (API, service logic, UI flow).
- Do not modify or skip existing tests to make a change pass.
- Document manual verification steps in the pull request when a change cannot be covered by automated tests.

## 6. Commit message conventions

Use short imperative subjects prefixed with a type, optionally followed by a scope:

```
<type>(<optional scope>): <summary>
```

| Type | Use for |
| --- | --- |
| `feat` | New feature or capability |
| `fix` | Bug fix |
| `docs` | Documentation or diagrams only |
| `test` | Adding or improving tests |
| `refactor` | Code restructuring without behavior change |
| `perf` | Performance improvement |
| `ci` | CI workflow changes |
| `chore` | Tooling, dependencies, housekeeping |

Examples: `feat: add CSV export for supplier evaluation`, `fix: validate currency before saving profitability scenario`, `docs: add Mermaid deployment diagram`.

Keep the subject under 72 characters, use the body to explain *what* and *why*, and avoid mixing unrelated changes in one commit.

## 7. Pull request workflow

1. Create a branch from the latest `main` following the naming convention above.
2. Implement the change with tests and documentation updates.
3. Run the test suites listed in section 5 and confirm CI is green.
4. Open a pull request against `main` with a clear description: purpose, summary of changes, affected endpoints or pages, screenshots for UI changes, and test results.
5. Address review comments with new commits (do not force-push shared branches).
6. A pull request is merged after approval and passing checks. Delete the branch once merged.

Keep pull requests focused and reasonably small. If a change affects the API contract, database schema or scoring formulas, call it out explicitly in the description.

## 8. Issue reporting

Search existing issues first. When opening a new issue, include:

- **Summary** — what happened and what was expected.
- **Steps to reproduce** — exact steps, inputs or payloads.
- **Environment** — operating system, browser, Python/Node versions, Docker or local setup.
- **Evidence** — error messages, HTTP status codes, relevant log lines or screenshots.
- **For data or model issues** — product HS code, market code, model name and the API response if available.

Use labels such as `bug`, `enhancement`, `documentation` or `good first issue` where available. For security vulnerabilities, follow section 9 instead of opening a public issue.

## 9. Security and responsible data handling

- **Never commit secrets.** `.env` files, API keys, passwords, tokens, private datasets and database dumps are excluded by `.gitignore`; report accidental exposure immediately and rotate the affected credentials. The optional LLM key (`DEEPSEEK_API_KEY`) is read only from environment variables.
- **Report vulnerabilities privately.** Contact the maintainers before disclosing authentication, authorization, injection or data-exposure issues publicly.
- **Use legitimate data only.** Do not add scraped marketplace data, unauthorized APIs or invented suppliers, competitors, prices, tariffs or metrics. New data sources must be publicly accessible or authorized, with license and attribution documented in `docs/DATA_SOURCES.md`.
- **Label demo data.** Any sample or synthetic dataset must be marked `demo_sample` in both storage and UI.
- **Respect user data.** Competitor, supplier, project and report records are private to their owner; authorization checks must be preserved in every new endpoint.
- **Keep the offline path working.** Every feature must remain functional without any external AI service; LLM usage is optional and must degrade gracefully.
