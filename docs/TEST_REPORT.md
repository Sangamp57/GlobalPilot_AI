# Test Report — GlobalPilot AI

All results below were produced by executing the real test suites and applications on 2026-12-29 (UTC). Nothing in this report is projected or estimated; every number is copied from an actual run.

## 1. Environment

| Component | Version / detail |
| --- | --- |
| OS | Windows (local development), Docker Desktop 29.10.1 with Linux containers |
| Python | 3.15.2 (backend venv, `requirements.txt` pins); CI uses Python 3.13 |
| Node.js / npm | v26.13.1 / 11.20.0 locally; CI uses Node 22 |
| Browser (E2E) | Google Chrome via Playwright (installed channel, headless) |
| Database | SQLite (default local + pytest), PostgreSQL 16 (Docker Compose) |
| Git | 2.56.1; remote `https://github.com/Sangamp57/GlobalPilot_AI.git` |

## 2. Automated test suites

### 2.1 Backend — pytest (62 passed)

Command: `cd backend && .venv\Scripts\python -m pytest -q` → **62 passed** (latest run 33.4 s).
The suite runs the real Alembic migration (`alembic upgrade head`) against a fresh SQLite database and then the real seed script before executing tests.

| Test file | Tests | What is covered |
| --- | ---: | --- |
| `tests/test_security.py` | 9 | bcrypt hashing/salting, JWT roundtrip/tamper/expiry, rate limiter window & buckets, HTTP 429 via middleware, spoofed `X-Forwarded-For` ignored unless trusted proxy enabled |
| `tests/test_services.py` | 11 | weight normalization, min-max normalization, grading thresholds, profitability formulas & rounding reconciliation, loss/zero-duty/auto-FX warnings, unsupported currency, scenario comparison rules, 6-language offline marketing output, fallbacks |
| `tests/test_api_reference.py` | 16 | health, product search/filter/detail, countries & indicators, FX, dashboard overview, market-score structure/order/determinism/exclusions/weights/subset, market profile, trade endpoints, product opportunities, forecast options & evaluation report consistency, forecast best/other models/naive equality/cache, validation errors, CSV export format, tariff-answer honesty |
| `tests/test_api_auth_flows.py` | 9 | register/login/profile/password change, 401/403/404/409/422 paths, project CRUD + isolation, competitor CRUD/CSV import/export/analyze/isolation/demo protection, supplier CRUD/import/evaluate/flags, profitability API + saved scenarios, marketing API languages, assistant intents & grounding, agent catalog, `/agents/run` for all eight agents + auth rules + failed-run logging |
| `tests/test_api_reports_admin.py` | 10 | anonymous full orchestrator report (9 agent runs, all sections, recommendations ordering, sources), report without pricing/demo (not_provided/no_data/skipped), agent failure isolation (partial report), validation, saved report lifecycle + ownership + admin access + PDF, admin access control, stats/sources/config/settings, user management (self-protection, deactivate blocks tokens, login 403, reactivate), FX upsert logic, refresh endpoint paths with stubs (worldbank/fx/comtrade background/upstream failure 502) |
| `tests/test_llm.py` | 7 | optional LLM config/availability, mocked chat-completions parsing, DB response caching, error/invalid-JSON handling, marketing LLM sanitization & caching & `use_llm=false`, offline fallback on failure, assistant LLM mode with grounding retained, API `use_llm` toggle, admin config reports configured LLM without exposing the key |

Warnings: none failing; FastAPI/Alembic deprecation warnings were removed.

### 2.2 Frontend — Vitest (58 passed) + typecheck + lint + build

| Check | Command | Result |
| --- | --- | --- |
| Unit tests | `npm test` | **4 files / 58 tests passed** (format, utils, i18n, API client) |
| Type check | `npm run typecheck` | passed (`tsc --noEmit`, strict) |
| Lint | `npm run lint` | passed — 0 errors, 22 warnings (React Compiler `react-hooks/set-state-in-effect` advisory) |
| Production build | `npm run build` | passed — 18 static routes generated |

### 2.3 End-to-end browser tests — Playwright (18/18 steps)

Command: `cd e2e && npm test` (`e2e/run-e2e.mjs`, Chrome headless, 1440×900 + 390×844 mobile context). The suite drives the **real UI against the real backend**, downloads a real CSV and a real PDF, and writes the 31 screenshots in `docs/screenshots/`.

| # | Step | Result |
| ---: | --- | --- |
| 1 | Landing page loads with real headline and KPIs | PASS |
| 2 | Login page + demo credential quick-fill | PASS |
| 3 | Sign in as demo seller (JWT stored) | PASS |
| 4 | Dashboard: KPIs, world map, ranking, trends, opportunities, agent activity (≥ 2 ECharts canvases) | PASS |
| 5 | Dashboard workspace: create and delete a research project | PASS |
| 6 | Dark theme + Chinese localization (persisted locale) | PASS |
| 7 | Products: ranking, search ("phone" → Telephones) | PASS |
| 8 | Markets: scoring run, ranking, explanation | PASS |
| 9 | Forecast: run model, metrics, backtest, CSV download verified | PASS |
| 10 | Competitors: analyze demo dataset, add own record, analyze again, delete | PASS |
| 11 | Suppliers: evaluate weighted scores | PASS |
| 12 | Profitability: calculate, add two scenarios, compare | PASS |
| 13 | Marketing Studio: generate Chinese copy offline | PASS |
| 14 | Assistant: grounded answer with citations (suggested prompt) | PASS |
| 15 | Reports: run orchestrator (9 agents), view report, download PDF (`%PDF-`, > 20 KB), delete | PASS |
| 16 | Profile page loads | PASS |
| 17 | Admin: administrator login, overview, data sources, users, settings tabs | PASS |
| 18 | Mobile viewport: dashboard renders, navigation drawer opens | PASS |

The suite was executed twice with the same result:
1. Against the local development stack (uvicorn on :8000 + `next start` on :3000) → **18/18**.
2. Against the **Docker Compose production stack** (`docker compose up -d --build`: frontend container on :3000, backend container on :8000, PostgreSQL 16) → **18/18**.

## 3. Database & deployment verification

| Check | Result |
| --- | --- |
| Alembic `upgrade head` on fresh SQLite | passed |
| Alembic `check` (no pending schema drift) | `No new upgrade operations detected.` |
| Alembic `downgrade base` then `upgrade head` | passed |
| Alembic `upgrade head` on PostgreSQL 16 | passed |
| `seed.py` idempotency (run twice on PostgreSQL) | passed — same row counts |
| API flows against PostgreSQL 16 (health, dashboard, markets, forecast, report + PDF, admin stats) | passed |
| Backend Docker image build (`docker build backend`) | passed |
| Backend container against PostgreSQL (`--health` → healthy) | passed |
| `docker compose up -d --build` (db + backend + frontend) | images built; db healthy, backend healthy, frontend HTTP 200 |
| E2E suite against Compose stack | 18/18 passed |
| `docker compose config` | valid |
| GitHub Actions run on `b96745f` (first CI run) | Backend job **success**; Frontend job **failure** at `actions/setup-node` — lock file `frontend/package-lock.json` did not exist on `main` yet because the frontend was still on `feat/frontend` (see §5) |
| GitHub Actions run on `722801a` (after merge + workflow upgrade) | **success** — both jobs green |
| GitHub Actions run on final `main` (`5be930c`) | **success** — backend (pytest) and frontend (tests + production build) jobs green |
| Live admin data-source refresh (Compose backend → upstream APIs) | `fx`: 200, 32 rows processed; `worldbank`: 200, 5 669 rows processed; `comtrade` background refresh: `running` → `ready` after 152 s, 8 720 rows (see §4) |

## 4. Live admin data-source refresh

Executed against the running Compose stack with the administrator account:

- `POST /api/v1/admin/data-sources/worldbank/refresh` → **200**, “Refreshed 'worldbank' successfully (5669 rows processed)”, source status `ready`, `last_refreshed_at` updated.
- `POST /api/v1/admin/data-sources/fx/refresh` → first live attempt exposed a real bug (`NameError: build_fx` left over in `_refresh_fx`); fixed by extracting `_upsert_fx_rows` and covering it with a unit test (`test_admin_fx_upsert_logic`); after rebuilding the backend image the live call returned **200**, “Refreshed 'fx' successfully (32 rows processed)”.
- `POST /api/v1/admin/data-sources/comtrade/refresh` → **200** (“Comtrade refresh started in the background…”); the background job downloaded all 22 batch-years inside the container from the UN Comtrade public preview API and rebuilt the panel: status changed `running` → `ready` after **152 s**, `record_count` 8 720, `last_refreshed_at` updated to the completion time, notes “Refreshed via admin panel from the UN Comtrade public preview API (annual imports, HS4, partner = World).”

## 5. GitHub Actions failure analysis and fix (commit `b96745f` → `722801a`)

- **Failed run:** [52523690123](https://github.com/Sangamp57/GlobalPilot_AI/actions/runs/52523690123) on `b96745f` — job *Frontend tests and build* failed at step *Run actions/setup-node@v4*; job *Backend tests (pytest)* passed.
- **Root cause:** the workflow enabled `actions/setup-node` caching with `cache-dependency-path: frontend/package-lock.json`, but at `b96745f` the `frontend/` directory existed only on branch `feat/frontend` and had not yet been merged into `main`. GitHub's annotation confirmed: *“Some specified paths were not resolved, unable to cache dependencies.”*
- **Fix:** merged `feat/frontend` into `main` (`d846c2c`, including `frontend/package-lock.json`), upgraded the workflow to the current Node 24 action majors (`actions/checkout@v7`, `actions/setup-node@v7`, `actions/setup-python@v7`), added `permissions: contents: read` and a concurrency group, and kept both test jobs unchanged (no tests disabled or bypassed).
- **Verification:** run [52528046324](https://github.com/Sangamp57/GlobalPilot_AI/actions/runs/52528046324) on `722801a` completed with conclusion **success**; every step of both jobs (checkout, setup, install, tests, production build) passed. Subsequent runs on `main` — including the final commit `5be930c` (run [52531157018](https://github.com/Sangamp57/GlobalPilot_AI/actions/runs/52531157018)) — also completed with conclusion **success**.

## 6. Security review checklist

| Area | Verification |
| --- | --- |
| Password storage | bcrypt (cost 12); hashes never returned by any endpoint (tested) |
| Tokens | JWT HS256 with expiry; tampered/expired tokens rejected; inactive accounts blocked (403) |
| Authorization | Ownership checks on projects, reports, competitor/supplier rows and scenarios; admin-only routes return 403 for normal users, 401 unauthenticated; self-deactivation/demotion blocked |
| Input validation | Pydantic schemas on all bodies; 422 on invalid input; CSV uploads limited to 2 MB / 500 rows with per-row validation errors |
| Rate limiting | Per-IP sliding window (30/min auth, 40/min assistant/marketing/report, 300/min other); 429 + `Retry-After`; spoofed `X-Forwarded-For` ignored unless `TRUST_PROXY_HEADERS=true` (tested) |
| Secrets | No keys/passwords in the repository or git history; `.env` ignored; LLM key read only from environment and never stored/returned (tested) |
| Data integrity | Demo datasets flagged `demo_sample`; tariff answers contain no invented rates; forecasts/reports include limitations |
| CORS | Explicit allow-list from `CORS_ORIGINS` |
| SQL injection | SQLAlchemy ORM parameterized queries throughout |
| Dependency pinning | `requirements.txt` + `requirements.lock.txt`, `package-lock.json` |

## 7. Not verified / residual limitations

- **Live DeepSeek LLM calls:** no API key was available in this environment; the optional LLM client is verified with a mocked HTTP transport (`tests/test_llm.py`). Offline mode is fully verified end-to-end.
- **UN Comtrade background refresh inside Docker:** verified live (§4) — the 22-request download completed in ~152 s inside the container and updated the database.
- **Browsers other than Chrome:** E2E was executed in Chrome (desktop + emulated mobile viewport). The layout is responsive by design but Safari/Firefox were not executed.
- **Multi-worker rate limiting:** in-memory limiter is per process by design (documented limitation).

## 8. Documentation and diagram validation

| Check | Result |
| --- | --- |
| Mermaid sources (`docs/diagrams/*.mmd`, 12 diagrams) validated and rendered with `@mermaid-js/mermaid-cli` (Mermaid v11) | 12/12 rendered successfully; `.svg` and `.png` outputs generated |
| Diagram rendering inspected | all 12 rendered previews reviewed (tables, labels and connectors present; no parse errors) |
| Diagrams embedded in documentation | 12 diagrams embedded across `README.md` (2), `ARCHITECTURE.md` (8), `docs/DATABASE.md`, `docs/DATA_SOURCES.md`, `docs/MODEL_EVALUATION.md`, `docs/USER_GUIDE.md` |
| Documentation content review | no references to internal development model assignments, coding-agent workflows or temporary planning instructions; counts and versions checked against the implementation (17 routers, 18 tables, 62 backend tests, 58 frontend tests, 18 E2E steps, 31 screenshots) |
| Relative links and images in all markdown files | 70 relative links across 20 markdown files checked; 0 broken |
| Documentation changes vs application code | documentation-only commit; backend and frontend test suites and CI remained green |

## 9. Reproduce

```bash
# Backend
cd backend && .venv/Scripts/python -m pytest -q            # 62 passed

# Frontend
cd frontend && npm test && npm run typecheck && npm run lint && npm run build   # 58 passed

# E2E (with backend :8000 and frontend :3000 running, e.g. docker compose up -d)
cd e2e && npm install && npm test                          # 18/18
```
