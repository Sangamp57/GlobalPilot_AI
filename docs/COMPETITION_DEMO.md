# Competition Demonstration Guide (三创赛)

**Project:** GlobalPilot AI (智航跨境) — *Discover Products. Analyze Markets. Trade Smarter.*
**Team:** Newton · Yunnan University · National University E-commerce Innovation Competition (三创赛)

This guide walks through a complete 8–10 minute live demonstration using the real application, followed by backup instructions and preparation notes for judges' questions.

## 1. Before the session (5 minutes)

1. Start the backend and frontend (see `README.md`; the simplest local setup is two terminals):

   ```bash
   # Terminal 1 — backend (http://localhost:8000)
   cd backend
   alembic upgrade head
   python scripts/seed.py
   uvicorn app.main:app --port 8000

   # Terminal 2 — frontend (http://localhost:3000)
   cd frontend
   npm install
   npm run dev
   ```

2. Confirm `http://localhost:8000/health` returns `"database": "ok"` and `"demo_mode": true`.
3. Open `http://localhost:3000` in a browser. The whole demo works **without any paid AI API or external service** because the seeded database, cleaned datasets and trained models are stored locally.
4. Demo accounts: `demo@globalpilot.ai / Demo1234!` (seller) and `admin@globalpilot.ai / Admin1234!` (administrator). The login page has one-click demo credential buttons.

## 2. Suggested 10-minute flow

| Time | Page | What to show | What to say |
| --- | --- | --- | --- |
| 0:00 | `/` Landing | Problem → solution, 8 agents overview | "SMEs and student sellers must choose products and markets with little data. GlobalPilot AI turns open UN Comtrade and World Bank data into decisions through eight specialized agents under one orchestrator." |
| 0:45 | `/dashboard` | KPIs (20 products, 40 markets, 8 720 trade observations, 2015–2025), interactive world map, demand trend, top opportunities, live agent activity feed | "The dashboard is fed by real data — 8 720 annual import observations, 5 669 macro indicators, 32 exchange rates. Hover the map for latest imports and average opportunity score." |
| 1:45 | `/products` | Search "phone" or HS 8517, category filter, ranked opportunity list with score breakdown, compare products | "Product Discovery ranks categories by import size, growth, momentum and average market score with adjustable weights — every number is explained." |
| 3:00 | `/markets` | Pick HS 8517, compare markets, adjust weight sliders, run scoring; show radar/breakdown and explanation; click a market for the profile panel | "Market Intelligence scores each market 0–100 from six normalized components with adjustable weights; here Saudi Arabia ranks first on growth and momentum while the US dominates on size. The score is relative and explainable — not a black box." |
| 4:30 | `/forecast` | Pick product + market (e.g. HS 8517, United States), model "best", horizon 3; show chart with 90 % interval, actual-vs-predicted, model comparison table, feature importance, evaluation report; click CSV download | "This is not an LLM wrapper: we trained XGBoost on pooled lag features and compared it against four baselines with chronological splits. XGBoost achieved 12.79 % validation WAPE and 13.85 % test WAPE versus 13.06 % / 14.59 % for the naive forecast. The 2022–2025 backtest and the 90 % uncertainty band come from held-out residuals. Imports are a demand proxy, not retail sales — we state that everywhere." |
| 6:00 | `/profitability` | Enter unit cost 420 CNY, selling price 129 USD, freight 6.5, duty 0 (or a verified rate), platform 12 %, payment 2.9 %, marketing 9; show per-unit P&L, margin, break-even; add a second scenario and compare; save scenario after logging in | "Profitability Analysis is deterministic arithmetic with editable assumptions and a clear split between verified inputs and estimates. Duty rates are never invented — the tool warns when duty is 0 % and links to official tariff portals." |
| 7:15 | `/marketing` | Generate a Chinese listing for HS 8517 in Saudi Arabia with two features; switch language to Arabic or Spanish; show SEO keywords, ads, campaign ideas | "Localized Marketing works offline with six-language templates (en/zh/es/fr/de/ar) and can optionally call a configured DeepSeek-compatible LLM. Drafts contain no invented sales, certification or price claims." |
| 8:00 | `/assistant` | Ask: "Which markets are best for HS 8517?", then "cost 100 yuan, selling price 40 USD, duty 10%, platform fee 10%", then "What are the tariffs for phones in the US?" | "The research assistant answers from project data with citations and evidence. It computes profit from your numbers and refuses to invent tariff or legal requirements, pointing to official portals instead." |
| 9:00 | `/reports` (logged in) | Generate a full report for HS 8517 in USA/DEU/JPN with pricing assumptions and a research question; show the nine-step agent run statuses, the report sections and recommendations; download the PDF | "The Central AI Orchestrator runs eight specialized agents with LangGraph, records status and duration of each, and synthesises a ranked, evidence-based report with assumptions and limitations. Here is the professional PDF export." |
| 10:00 | `/admin` (admin login) | Data-source registry, refresh buttons, user management, model artefacts, LLM configuration | "Administrators manage data freshness, users and model configuration. API keys live only in environment variables; the platform runs fully offline." |

## 3. Backup plan

- **No internet at the venue:** everything (data, models, scoring, templates, PDF) runs offline. Do not use the admin refresh buttons, which contact upstream APIs.
- **If the frontend dev server fails:** the production build can be served with `npm run build && npm run start`. The API documentation at `http://localhost:8000/docs` can demonstrate endpoints.
- **If a page shows an error:** use its retry button; check that the backend on port 8000 is running. The dashboard and all analyses work without logging in; only saving projects/reports, competitor/supplier datasets, scenarios and the admin panel require login.

## 4. Judges' questions — prepared answers

**Q: Is this just an LLM wrapper?**
No. All scoring, forecasting, profitability, competitor and supplier analysis are deterministic Python computations. XGBoost is trained on 7 120 feature rows from 8 720 real trade observations with chronological validation and test splits. The LLM is optional and used only to rephrase grounded drafts; the default mode is fully offline.

**Q: Where does the data come from and is it allowed?**
UN Comtrade's free public preview API (annual imports by HS4, 40 reporting economies), World Bank Indicators API v2 and ECB reference rates via Frankfurter (plus ExchangeRate-API open access for currencies the ECB does not publish). No scraping, no unauthorized sources. Licenses and retrieval dates are stored and shown.

**Q: How do you know the forecast is accurate?**
We report held-out metrics, not in-sample claims: validation (2022–2023) and test (2024–2025) WAPE/MAE/RMSE for five models, plus actual-vs-predicted charts. XGBoost was selected on validation WAPE only (12.79 %), with test WAPE 13.85 %. We also state that imports are a demand proxy and that multi-step intervals are approximate.

**Q: What stops the AI from inventing tariffs or competitor prices?**
The platform provides no tariff-rate database at all; trade-rule questions and the Trade Intelligence agent only return official lookup portals. Competitor and supplier analyses accept only user-uploaded/authorized data plus a clearly labeled fictional `demo_sample` dataset; every table, evidence block and disclaimer marks demo rows.

**Q: Why is the top market Saudi Arabia for telephones in a five-market comparison?**
Because scores are normalized **within the compared set** and weighted by growth, momentum, size, GDP per capita, openness and stability. Saudi Arabia's import growth and size score highly in that subset; the explanation card and component table show exactly why. Users can change weights and markets.

**Q: What is the business model / entrepreneurship angle (三创赛)?**
GlobalPilot AI targets SMEs and student entrepreneurs in Yunnan and across China who sell cross-border, particularly toward Southeast and South Asian markets included in the dataset (Vietnam, Thailand, Malaysia, Singapore, Philippines, Indonesia, India). A free offline tier serves individual sellers; a hosted tier with data refresh, team projects and optional LLM copy could be offered as a low-cost subscription to incubators, university e-commerce programmes and SME service providers. The innovation is the combination of explainable trade-data scoring, a genuinely trained forecasting model and eight coordinated agents in an offline-capable, bilingual platform.

**Q: What are the limitations?**
Annual data only (no monthly seasonality), import statistics as a demand proxy, user-provided competitor/supplier datasets, no tariff/legal verification, and optional LLM features require a user-supplied API key. These limitations are documented in the app, report PDFs and `docs/MODEL_EVALUATION.md` / `docs/DATA_SOURCES.md`.

## 5. Feature-to-judging-criteria map

| Criterion | Evidence in the demo |
| --- | --- |
| Innovation | Explainable six-component market scoring; real trained XGBoost with chronological evaluation; LangGraph orchestration of 8 agents + synthesizer; offline-first AI |
| Creativity | World map dashboard; automated PDF intelligence report; six-language marketing studio; grounded research assistant that refuses to invent rates |
| Entrepreneurship | End-to-end SME workflow from product selection to market entry, unit economics, supplier verification and localized listing; Yunnan / Southeast Asia relevance; viable free + hosted tiers |
| Technical depth | FastAPI + SQLAlchemy + Alembic (PostgreSQL/SQLite), JWT auth, rate limiting, CSV import/export, Docker Compose, 53 automated backend tests, frontend tests |
| Integrity | Sources and licenses cited; demo data labeled; no fabricated tariffs, suppliers, competitors or metrics; limitations stated in every report |
