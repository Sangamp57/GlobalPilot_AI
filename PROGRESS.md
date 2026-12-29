# PROGRESS.md

> Restartable progress log. If development is interrupted, read this file plus `TASKS.md` and continue from the first unchecked item.

## Current status

- **Milestone:** M1 — Architecture, contract and Git workflow established; parallel development starting.
- **Branch:** `main` (Agent 1) · `feat/frontend` worktree (Agent 2)

## Completed

### M0 — Discovery (2026-12-29)
- Verified GitHub repo `Sangamp57/GlobalPilot_AI` is empty and push credentials work through Git Credential Manager (`git ls-remote` exit 0).
- Verified toolchain: git 2.56, Node v26.13, npm 11.20, Python 3.15.2, Docker CLI 29.10 (daemon not running locally).
- Verified live access: PyPI, World Bank API v2, UN Comtrade public preview API, Frankfurter FX API.
- Probed Comtrade preview constraints: 1 period per request, ≤ 500 records per request, short-term rate limiting → downloader will batch all HS codes per reporter group and cache responses.
- Verified models available to subagents: `opencode/deepseek-v4.1-flash-free` (DeepSeek V4.1 Flash 1214 Free) and `opencode-go/deepseek-v4.1-flash` (DeepSeek V4.1 Flash 1214).

### M1 — Architecture & contract (2026-12-29)
- Wrote REQUIREMENTS.md, ARCHITECTURE.md, API_CONTRACT.md (full endpoint/schema specification), AGENTS.md (ownership, branches, protocol).
- Downloaded Natural Earth 1:110m countries GeoJSON (public domain) to `frontend/public/geo/world-countries.geojson`.
- Initialized Git on `main`, created worktree on `feat/frontend` and moved it inside the project folder to `E:\GlobalPilot AI\.worktrees\frontend` (per user requirement all folders stay inside `E:\GlobalPilot AI`).

## Next up
- Agent 1: backend scaffold, data pipeline, ML, agents, API.
- Agent 2: Next.js frontend against API_CONTRACT.md.
