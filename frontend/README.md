# GlobalPilot AI — Frontend

Next.js (App Router) + TypeScript + Tailwind CSS v4 + Apache ECharts frontend for **GlobalPilot AI**, a cross-border e-commerce decision-support workspace.

- 15 pages wired to the FastAPI backend defined in [`API_CONTRACT.md`](../API_CONTRACT.md)
- Bilingual **English / 简体中文** UI, **light / dark** themes, responsive layout with mobile drawer
- Typed API client, auth guards, loading/empty/error states on every data view, lazy-loaded charts and world map
- Unit tests with Vitest + React Testing Library

User documentation: [`docs/USER_GUIDE.md`](../docs/USER_GUIDE.md) · Design system: [`docs/DESIGN_SYSTEM.md`](../docs/DESIGN_SYSTEM.md)

## Quick start

```bash
cp .env.example .env.local   # NEXT_PUBLIC_API_URL=http://localhost:8000/api/v1
npm install
npm run dev                  # http://localhost:3000
```

The backend must be running (default `http://localhost:8000`). With Docker Compose from the repository root, the frontend is served at `http://localhost:3000` and built with the `NEXT_PUBLIC_API_URL` build argument.

Demo accounts (quick-fill buttons on `/login`):

| Role | Email | Password |
| --- | --- | --- |
| User | `demo@globalpilot.ai` | `Demo1234!` |
| Admin | `admin@globalpilot.ai` | `Admin1234!` |

## Scripts

| Command | Description |
| --- | --- |
| `npm run dev` | Start the dev server |
| `npm run build` | Production build (includes TypeScript check) |
| `npm run start` | Serve the production build |
| `npm run lint` | ESLint |
| `npm run typecheck` | `tsc --noEmit` |
| `npm test` | Vitest run (formatters, utils, i18n, API client) |
| `npm run test:watch` | Vitest watch mode |

## Environment

| Variable | Default | Notes |
| --- | --- | --- |
| `NEXT_PUBLIC_API_URL` | `http://localhost:8000/api/v1` | Backend API base including `/api/v1`. Inlined at build time. |

No frontend secrets are required. The optional LLM key (`DEEPSEEK_API_KEY`) lives only on the backend; without it the app runs fully in deterministic offline mode.

## Structure

```
src/app/            routes: /, /login, /register, /(app)/{dashboard,products,markets,forecast,competitors,suppliers,profitability,marketing,assistant,reports,profile,admin}
src/components/     ui primitives, providers, guards, shell, charts, report view
src/lib/            types, api client, formatters, i18n dictionary, hooks, utils
src/lib/__tests__/  Vitest suites
public/geo/         world-countries.geojson used by the choropleth map
```

## Docker

```bash
docker build -t globalpilot-frontend --build-arg NEXT_PUBLIC_API_URL=http://localhost:8000/api/v1 .
docker run --rm -p 3000:3000 globalpilot-frontend
```
