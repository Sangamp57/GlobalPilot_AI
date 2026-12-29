# GlobalPilot AI — User Guide

GlobalPilot AI is a cross-border e-commerce decision-support workspace. It combines public trade data (UN Comtrade), macroeconomic indicators (World Bank), and exchange rates (Frankfurter / ECB) with deterministic analytics and an optional LLM layer to help you answer four questions:

1. **What should I sell?** — product discovery ranked by import size, growth, momentum, and market attractiveness.
2. **Where should I sell it?** — market scoring, country profiles, trade flows, and demand forecasts.
3. **Can I make money?** — competitor positioning, supplier evaluation, and per-unit profitability modeling.
4. **How do I go to market?** — localized marketing copy, an AI research assistant, and a full exportable business report.

The interface is bilingual (**English / 简体中文**), supports **light and dark** themes, and works on desktop, tablet, and mobile.

---

## 1. Getting started

### Option A — Docker Compose (recommended for the full stack)

From the repository root:

```bash
docker compose up --build
```

| Service | URL |
| --- | --- |
| Frontend (this app) | http://localhost:3000 |
| Backend API + Swagger docs | http://localhost:8000/docs |
| API health check | http://localhost:8000/health |

The frontend is built with the `NEXT_PUBLIC_API_URL` build argument (default `http://localhost:8000/api/v1`).

### Option B — Local development

Prerequisites: Node.js 20.9+ (Node 22 LTS recommended) and a running backend on `http://localhost:8000`.

```bash
cd frontend
cp .env.example .env.local     # adjust NEXT_PUBLIC_API_URL if needed
npm install
npm run dev                    # http://localhost:3000
```

Useful scripts:

| Command | Purpose |
| --- | --- |
| `npm run dev` | Start the Next.js dev server |
| `npm run build` | Production build (also type-checks) |
| `npm run start` | Serve the production build |
| `npm run lint` | ESLint (Next.js + React rules) |
| `npm run typecheck` | TypeScript check without emitting |
| `npm test` | Run the Vitest unit test suite once |
| `npm run test:watch` | Run tests in watch mode |

### Environment variables

| Variable | Default | Description |
| --- | --- | --- |
| `NEXT_PUBLIC_API_URL` | `http://localhost:8000/api/v1` | Base URL of the GlobalPilot AI FastAPI backend, including the `/api/v1` prefix. Inlined at build time. |

No secret keys are needed in the frontend. The optional DeepSeek LLM key is configured **only on the backend** (`DEEPSEEK_API_KEY`); when it is empty, every feature still works in deterministic **offline mode**.

### Demo accounts

The login and register pages include one-click demo credential buttons:

| Role | Email | Password |
| --- | --- | --- |
| Standard user | `demo@globalpilot.ai` | `Demo1234!` |
| Administrator | `admin@globalpilot.ai` | `Admin1234!` |

You can also create your own account on the **Register** page (8+ character password). Sessions are stored in the browser (`localStorage`, key `gp_token`); signing out or receiving a `401` clears the session and returns you to the login page.

---

## 2. Interface overview

The activity diagram below summarises the two access modes of the application: public exploration without an account, and the signed-in workspace for datasets, saved work, reports and administration.

```mermaid
%% GlobalPilot AI — User Activity Diagram
%% Rendered in docs/USER_GUIDE.md and docs/diagrams/README.md
flowchart TB
  START(["Visitor opens GlobalPilot AI"]) --> BROWSE["Browse public pages without an account<br/>Dashboard · Products · Markets · Forecast<br/>Profitability · Marketing Studio · AI Assistant"]

  subgraph PUB["Public exploration — no account required"]
    direction LR
    CHOOSE["Product discovery<br/>search by name or HS code · category filter"] --> SCORE["Market analysis<br/>run scoring · adjust weights · read explanation"]
    SCORE --> FORECAST["Demand forecasting<br/>choose market, model, horizon · backtest<br/>and uncertainty · download CSV"]
    FORECAST --> PROFIT["Profitability calculator<br/>cost, price, freight, fees<br/>margin · scenario comparison"]
  end

  BROWSE --> CHOOSE
  PROFIT --> NEED{"Save work, generate a report<br/>or manage a dataset?"}
  NEED -- "No" --> EXPLORE["Keep exploring<br/>Marketing Studio · AI Assistant"] --> DONE1(["Session complete"])
  NEED -- "Yes" --> AUTH{"Signed in?"}
  AUTH -- "No" --> LOGIN["Register or sign in<br/>JWT stored in localStorage · gp_token"] --> AUTHED
  AUTH -- "Yes" --> AUTHED["Signed-in workspace"]

  subgraph PRIV["Signed-in workspace"]
    direction LR
    DATASET["Competitor and supplier datasets<br/>add · edit · import CSV · analyze or evaluate"]
    SAVEWORK["Save a research project<br/>or profitability scenario"]
    REPORT["Reports<br/>configure product, markets, pricing,<br/>marketing language, research question"] --> RUN["Central orchestrator runs 9 steps<br/>8 agents + synthesis"] --> VIEW["Review report sections, recommendations,<br/>assumptions, limitations, agent trace"]
    VIEW --> PDF["Download PDF report"]
    VIEW --> DELETE["Delete saved report"]
    ADMINC["Admin console<br/>data sources · users · settings"]
  end

  AUTHED --> DATASET
  AUTHED --> SAVEWORK
  AUTHED --> REPORT
  AUTHED -->|"administrator only"| ADMINC
  DATASET --> DONE2(["Task complete"])
  SAVEWORK --> DONE2
  PDF --> DONE2
  DELETE --> DONE2
  ADMINC --> DONE2

  classDef page fill:#e8efff,stroke:#2563eb,color:#0f1e3d
  classDef decision fill:#fef3c7,stroke:#d97706,color:#1f2937
  class CHOOSE,SCORE,FORECAST,PROFIT,DATASET,SAVEWORK,REPORT,RUN,VIEW,PDF,DELETE,ADMINC page
  class NEED,AUTH decision
```

- **Landing page (`/`)** — product overview, the eight specialized agents, workflow, and calls to action. The header switches to **Open workspace** when you are signed in.
- **Sidebar navigation** — grouped into *Intelligence* (Dashboard, Products, Markets, Forecast), *Strategy* (Competitors, Suppliers, Profitability, Marketing Studio, Assistant), and *Workspace* (Reports, Profile, Admin). On small screens the sidebar collapses into a slide-over menu opened from the top bar.
- **Top bar** — breadcrumb/title, **language switcher (EN / 中文)**, **light/dark theme toggle**, and the account menu (Profile, Admin for administrators, Sign out).
- **Pages that need an account** — Competitors, Suppliers, Reports, Profile, and Admin show a sign-in prompt (or a permission notice for non-admins on Admin) and return you to the requested page after login.
- **Language & theme** — both preferences are remembered in the browser; changing the language while signed in also saves it to your profile. Dates and numbers are formatted for the active locale.
- **Status badges** — `Live`, `Demo sample`, `Offline`, and `LLM enhanced` tell you where data comes from and which engine produced AI content.

---

## 3. Page-by-page guide

### 3.1 Landing (`/`)

Public marketing page describing the platform, the workflow (Discover → Analyze → Forecast → Position → Source → Price → Launch → Report), the eight agents, data transparency principles, and links to sign in, register, or jump straight into the dashboard.

### 3.2 Login & Register (`/login`, `/register`)

- Email + password sign-in with inline validation and clear API error messages (invalid credentials, inactive account, rate limit with retry delay).
- Demo credential quick-fill buttons for the standard user and administrator accounts.
- Registration collects full name, email, company (optional), preferred language, and password with confirmation.
- After signing in you are returned to the `?next=` page when present, otherwise `/dashboard`.

### 3.3 Dashboard (`/dashboard`)

A public executive overview plus an authenticated workspace section.

- **KPI cards** — tracked markets, products, trade observations, year range, reports generated, available agents, and data freshness.
- **Interactive world map** — latest import value and opportunity score per market; click a country to open a detail panel with score, imports, YoY growth, and macro growth. A ranked market list sits beside the map.
- **Demand trend chart** — total imports across tracked markets and products by year.
- **Agent activity feed** — most recent agent executions with status, duration, and summary.
- **Top product opportunities** — ranked products with links to Market Intelligence (`/markets?product=…`) and Forecast (`/forecast?product=…&market=…`).
- **Your workspace** (signed in) — research projects (create, rename/delete via modal) and saved reports (open or delete).

### 3.4 Product Discovery (`/products`)

- Browse and filter the product catalog by search text and category.
- **Opportunity ranking** scores every product 0–100 from import size, growth, momentum, and average market score, with a per-product breakdown.
- **Compare up to four products** on a radar chart to see which dimensions drive each score.
- Each product links to Market Intelligence and Demand Forecasting for that product.
- Expand **Methodology** to read how scores and weights are computed.

### 3.5 Market Intelligence (`/markets`)

- Choose a product, optional candidate countries (ISO3 codes; empty = all countries with trade data), a look-back window (3–10 years), and weights for **market size, growth, momentum, economic strength, openness, and stability** (sliders are normalized to 100%).
- Scoring runs automatically whenever inputs change and produces a ranked table (latest imports, CAGR, YoY, score 0–100, grade A–D), a clickable world score map, and an **analyst explanation**.
- Select any ranked market to inspect its component breakdown, radar chart, and **country profile** panel (World Bank indicators, top products, import series, sources).
- Requested countries without enough observations are listed as **excluded** with the reason.
- Methodology notes explain the scoring formula.

### 3.6 Demand Forecasting (`/forecast`)

- Select a product, market, forecasting model (`best` auto-selects, or choose a specific model), and horizon (1–5 years). Links from other pages pre-fill `?product=` and `?market=`.
- Results include a history + forecast chart with 90% prediction interval, forecast table, model used, held-out accuracy metrics (MAE, RMSE, WAPE), feature importance, backtest table, interpretation, limitations, and sources.
- **Export CSV** downloads the forecast points.
- A global **model comparison** panel summarizes evaluation results across candidate models.

### 3.7 Competitor Analysis (`/competitors`) — sign-in required

- Choose a product, display currency, optional target price, and whether to include **demo sample** records; then run the analysis.
- The analysis tab shows a price-band distribution chart, a positioning bar chart, statistics tiles (min/median/mean/max price, average rating, reviews, monthly sales), the competitor table (price, price index, tier, rating, sales, value score, data source), deterministic **opportunities**, evidence, sources, and a disclaimer.
- The **records** tab lets you manage your own competitor entries: create, edit, delete, import from CSV, and export visible rows. Demo rows are read-only and clearly badged.

### 3.8 Supplier Evaluation (`/suppliers`) — sign-in required

- Choose a product, whether to include demo sample suppliers, and weights for **price, delivery, reliability, and quality** (defaults 30/20/30/20, normalized automatically).
- Ranked results show total score, grade (A ≥ 80, B ≥ 65, C ≥ 50, else D), verification status, and flags (for example `demo_sample`, `unverified_supplier`, or missing defect/on-time data), plus a stacked score-composition chart and per-supplier component explanations with formulas.
- Evidence, assumptions, sources, and disclaimers are shown below the results.
- The **records** tab supports create, edit, delete, CSV import, and CSV export. You can mark your own records as *user provided* or *document verified* and reference the verification source.

### 3.9 Profitability Calculator (`/profitability`)

- Enter per-unit assumptions: product unit cost (CNY), selling price and currency, freight, duty rate %, platform fee %, payment fee %, marketing cost, other costs, and monthly volume. Validation flags missing or negative numbers before calling the API.
- **Calculate** returns per-unit economics (landed cost, total cost, profit, margin, ROI, break-even price), a cost breakdown table and waterfall chart, monthly and per-order projections, a classification of verified vs. estimated inputs, assumptions, and warnings.
- **Save scenario** (signed in) persists the scenario; saved scenarios can be loaded or deleted.
- **Scenario comparison** — add 2–6 draft scenarios in the same currency and compare them on a grouped bar chart and table; the best scenario is highlighted. If currencies differ, the comparison is blocked with an explanation.

### 3.10 Localized Marketing Studio (`/marketing`)

- Choose product, target market, copy language (English, 简体中文, Español, Français, Deutsch, العربية), channel (marketplace, social, search, email), tone (professional, friendly, premium), optional feature highlights (pre-filled from the product keywords), and AI mode (Auto / LLM / Offline).
- Generated output includes listing title, bullet points, description, SEO keywords, ad headlines and descriptions, campaign ideas, hashtags, local notes, and a disclaimer. Arabic output is displayed right-to-left.
- The copy language is independent from the interface language.
- **Copy all** puts the full copy package on the clipboard; badges show whether the result came from the LLM or offline mode.

### 3.11 AI Research Assistant (`/assistant`)

- Optionally attach a product and market context and select the AI mode, then ask a question in natural language. Starter prompts and follow-up suggestions are clickable.
- Answers cite the underlying evidence, sources, and limitations. Conversation history (last 10 messages) is sent so follow-up questions keep context.
- **Copy** copies an answer; **New conversation** clears the thread. Failed messages show an inline error with a retry action.

### 3.12 Reports (`/reports`) — sign-in required

- **Saved reports** at the top lists your reports (administrators see all). Open a report, download its PDF, or delete it. The dashboard links here with `?open=<id>` to open a specific report.
- **Report builder** — choose the product, optional candidate countries, target market (or automatic), forecast model and horizon, an optional research question, whether to include demo sample records, and AI mode. The **Advanced** section exposes market weights, supplier weights, optional pricing assumptions (enable to include a profitability section), and marketing options (language, channel, tone).
- **Generate report** runs the central orchestrator (product discovery, market intelligence, demand forecasting, trade intelligence, competitor analysis, supplier evaluation, profitability, localized marketing, research assistant, and synthesis) and renders the full report: executive summary, market analysis with chart and table, forecast chart/table/metrics/backtest, trade intelligence (HS mapping, official lookups, top importers, constraints, notes), competitors, suppliers, profitability, marketing, research answer, prioritized recommendations with basis, agent run log, assumptions, limitations, and data sources.
- Sections that are unavailable (for example profitability when pricing was not provided) display an explanatory notice instead of empty charts.
- **Download PDF** fetches the server-generated PDF with your credentials.
- Report generation can take several seconds; a progress state is shown while the agents run.

### 3.13 Profile (`/profile`) — sign-in required

- Identity card with avatar initials, role, email, company, member-since date, and quick links (Admin for administrators, Sign out).
- **Account details** — edit full name, company, and preferred language; email is read-only. Saving updates the whole session and applies the chosen language.
- **Security** — change password by entering your current password, a new password (8+ characters), and confirmation. Inline validation catches mismatches and reuse of the current password.
- Shortcuts to Reports, Profitability, and Dashboard, plus a session summary.

### 3.14 Admin (`/admin`) — administrators only

Non-admin users see a permission notice. Administrators get four tabs:

- **Overview** — counts for users, active users, admins, products, countries, trade observations, indicators, reports, forecasts, agent executions, suppliers, competitors, and data sources.
- **Data sources** — status, organization, license, record count, last refresh, and notes for each source. Refreshing `worldbank` or `fx` runs synchronously; refreshing `comtrade` starts a background job and the page polls every 5 seconds while it is running. Errors from upstream APIs are shown with the server message.
- **Users** — search and filter by role and status; promote/demote users and activate/deactivate accounts with confirmation dialogs. Controls for your own account are disabled (the API rejects self-deactivation/demotion).
- **Settings** — system information (environment, version, database backend, rate limiting, demo mode), LLM configuration summary (provider, model, masked base URL, timeout, temperature, configured state — API keys are never exposed), editable LLM parameters (`llm_enabled`, `llm_temperature` 0–1.5, `llm_model`), the stored settings table, and the trained model artifacts table with metrics.

---

## 4. Data transparency

- **No fabricated data.** Demo competitor and supplier records are stored with an explicit `demo_sample` flag; they are labelled with a *Demo sample* badge in tables and mentioned in disclaimers. You can exclude them in Competitors and Suppliers (and in the Report builder) to analyze only your own records.
- **Sources** are listed with every analytical result (for example UN Comtrade, World Bank WDI, Frankfurter/ECB) together with the methodology and limitations.
- **Offline vs. LLM.** Trade numbers, scores, forecasts, supplier/competitor statistics, and profitability math are always computed deterministically on the backend. When a DeepSeek API key is configured and enabled, marketing copy, assistant answers, and research summaries may be generated by the LLM and are badged accordingly (`LLM enhanced` vs. `Offline deterministic`). Without a key the app is fully functional in offline mode.
- **Estimates vs. verified inputs.** The profitability output separates user-verified inputs from estimated or default values and shows warnings when assumptions look unusual.

---

## 5. CSV formats

**Competitors** (`name,marketplace,price,currency,rating,reviews_count,monthly_sales,revenue_estimate,url,notes`; only the first four are required).

**Suppliers** (`name,price_per_unit,currency,lead_time_days,country_code,contact,moq,on_time_rate_pct,defect_rate_pct,certifications,verified_source,notes`; `name`, `price_per_unit`, `currency`, and `lead_time_days` are required).

Both importers accept up to 2 MB / 500 rows and report how many rows were imported, skipped, or failed (with row numbers and reasons). Use the **Export CSV** action on a page to download the current rows in the exact format accepted by the importer.

---

## 6. Troubleshooting & FAQ

| Symptom | What to do |
| --- | --- |
| “Cannot reach the API server…” | Make sure the backend is running (http://localhost:8000/health) and that `NEXT_PUBLIC_API_URL` is correct. For Docker builds the URL is baked in at build time, so rebuild after changing it. |
| You are returned to `/login` unexpectedly | Your token expired or was rejected (`401`). Sign in again; you will land back on the page you were viewing when possible. |
| Data-source refresh fails with 502 | The upstream public API (World Bank, Frankfurter, or UN Comtrade) was unreachable or rate-limited. The source status is set to `error`; retry later. |
| Admin page shows “permission required” | Your account is not an administrator. Sign in with the admin demo account or ask an administrator to promote your account. |
| Language switch did not change API content | Analytical narratives come from the backend and may be English-only where the contract returns a single text field; UI labels, numbers, dates, and bilingual entity names follow the selected language. |
| Charts are blank | Charts load ECharts lazily in the browser. Ensure JavaScript is enabled and the backend has data; reload the page if the world map asset failed to load. |
| Report PDF does not download | PDF download requires a signed-in session that owns the report (or an administrator). Check that pop-up/downloads are allowed for the site. |
