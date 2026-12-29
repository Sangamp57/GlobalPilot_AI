# GlobalPilot AI — API Contract (v1)

This document is the single source of truth shared by the backend and the frontend.
The backend implements it; the frontend codes against it. Any change must be recorded in `DECISIONS.md` and reflected in the backend tests and the frontend API client.

- **Base URL (local):** `http://localhost:8000/api/v1`
- **Health check:** `GET http://localhost:8000/health` (outside `/api/v1`)
- **Interactive docs:** `http://localhost:8000/docs`
- **Content type:** `application/json` unless stated otherwise. Field names are `snake_case`.
- **Timestamps:** ISO-8601 UTC strings (e.g. `2026-12-29T12:00:00Z`).
- **Errors:** non-2xx responses return `{"detail": "<message>"}` (FastAPI validation errors return `{"detail": [{"loc": [...], "msg": "...", "type": "..."}]}`).
- **Auth:** `Authorization: Bearer <access_token>` (JWT, HS256).
- **Auth levels used below:**
  - **Public** – no token needed.
  - **Optional auth** – works anonymously; when a valid token is sent the result is additionally persisted to the user's account.
  - **Auth** – valid token required (401 otherwise).
  - **Admin** – valid token of a user with `role == "admin"` (403 otherwise).

## 0. Enumerations & shared shapes

```ts
type Role = "user" | "admin";
type Locale = "en" | "zh";
type Language = "en" | "zh" | "es" | "fr" | "de" | "ar";
type Currency = "USD" | "EUR" | "GBP" | "JPY" | "CNY" | "AUD" | "CAD" | "BRL" | "INR" | "MXN" | "KRW" | "SAR" | "PLN" | "IDR" | "SGD" | "MYR";
type ModelKey = "naive" | "seasonal_naive" | "moving_average" | "linear_trend" | "xgboost";
type AuthMode = "auto" | true | false; // "auto": use LLM only if server has it configured

interface User {
  id: number; email: string; full_name: string; company: string | null;
  role: Role; locale: Locale; is_active: boolean; created_at: string;
}

interface Product {
  id: number; hs_code: string; name_en: string; name_zh: string; category: string;
  description_en: string; description_zh: string; unit: string; keywords: string[]; created_at: string;
}

interface Country {
  code: string;            // ISO3, e.g. "USA"
  iso2: string;            // e.g. "US"
  name_en: string; name_zh: string; region: string; income_level: string;
  capital: string; latitude: number; longitude: number;
  latest_gdp_usd: number | null; latest_gdp_per_capita_usd: number | null;
  latest_population: number | null; latest_inflation_pct: number | null;
  latest_internet_pct: number | null; latest_year: number | null;
}

interface SourceRef { name: string; url: string; license?: string; detail?: string; retrieved_at?: string; }

interface AgentExecution {
  id: number; agent_key: string; agent_name: string; status: "completed" | "failed" | "skipped";
  summary: string; duration_ms: number; created_at: string; error?: string | null;
}
```

**Auth rule summary**

| Area | Auth |
| --- | --- |
| `/health`, `/auth/register`, `/auth/login` | Public |
| `/products*`, `/countries*`, `/fx/*`, `/dashboard/overview` | Public |
| `/markets/*`, `/trade/*`, `/forecast/*` | Public |
| `/marketing/generate`, `/assistant/chat`, `/agents`, `/agents/executions`, `/agents/run` | Public (see note on competitor/supplier agents) |
| `/profitability/calculate`, `/profitability/compare` | Public |
| `/agents/report` | Optional auth (saved to `ai_reports` only when authenticated) |
| `/auth/me`, `/projects*`, `/reports*`, `/competitors*`, `/suppliers*`, `/profitability/scenarios*` | Auth |
| `/admin/*` | Admin |

`POST /agents/run` with `agent_key` in `competitor_analysis` or `supplier_evaluation` requires auth (they read the user's dataset); all other agent keys are public.

---

## 1. Health

### `GET /health` → 200
```json
{"status":"ok","app":"GlobalPilot AI","version":"1.0.0","database":"ok","demo_mode":true,"llm_configured":false,"timestamp":"..."}
```
`demo_mode` is `true` when no LLM API key is configured (offline deterministic mode).

---

## 2. Authentication & Users

### `POST /auth/register` (Public) → 201
Request: `{ "email": "a@b.com", "password": "min 8 chars", "full_name": "Ada Lovelace", "company": "optional", "locale": "en" }`
Response: `{ "access_token": "...", "token_type": "bearer", "user": User }`
Errors: 409 email already registered; 422 validation.

### `POST /auth/login` (Public) → 200
Request: `{ "email": "...", "password": "..." }` → `{ "access_token": "...", "token_type": "bearer", "user": User }`
Errors: 401 invalid credentials; 403 inactive account.

### `GET /auth/me` (Auth) → `User`

### `PATCH /auth/me` (Auth)
Request (all optional): `{ "full_name"?, "company"?, "locale"?: Locale, "current_password"?, "new_password"? (min 8) }` → `User`.
Changing password requires `current_password`; wrong → 400.

**Seeded demo accounts** (documented on the login page):
`demo@globalpilot.ai / Demo1234!` (role user) and `admin@globalpilot.ai / Admin1234!` (role admin).

---

## 3. Research Projects (Auth)

```ts
interface Project {
  id: number; user_id: number; name: string; description: string | null;
  product_id: number | null; market_code: string | null;
  created_at: string; updated_at: string;
}
```
- `GET /projects` → `Project[]` (newest first, only the caller's projects)
- `POST /projects` body `{ name, description?, product_id?, market_code? }` → 201 `Project`
- `GET /projects/{id}` → `Project` (404 if missing or not owned; admins may read any)
- `PATCH /projects/{id}` body same optional fields → `Project`
- `DELETE /projects/{id}` → 204

---

## 4. Reference Data

### `GET /products?q=&category=&hs_code=&limit=100&offset=0` (Public)
`q` matches English/Chinese name, HS code or keywords (case-insensitive). → `{ "items": Product[], "total": number }`

### `GET /products/categories` → `{ "items": [{ "category": string, "count": number }] }`
### `GET /products/{id}` → `Product`

### `GET /countries?region=` → `Country[]` (sorted by name_en; `latest_*` from the newest World Bank observation for that country)
### `GET /countries/{code}` (ISO3, case-insensitive) →
```ts
{
  country: Country;
  indicators: { indicator_code: string; indicator_name: string; year: number; value: number; source: string }[];
  trade_available: boolean; // true when at least one trade_statistics row exists for the country
}
```

### `GET /fx/currencies` → `{ "items": string[] }` (e.g. `["USD","CNY","EUR",...]`)
### `GET /fx/rates?base=CNY` → `{ "base": "CNY", "date": "2026-12-28", "source": "Frankfurter (ECB reference rates)", "rates": { "USD": 0.1476, "EUR": 0.1382, ... , "CNY": 1.0 } }`
`rates[X]` = units of currency `X` per 1 unit of `base`. Missing base → 400.

---

## 5. Dashboard

### `GET /dashboard/overview` (Public) →
```ts
{
  kpis: {
    markets: number; products: number; trade_observations: number;
    year_min: number | null; year_max: number | null;
    reports_generated: number; agents_available: number;         // 8 specialized agents
  };
  market_map: [{
    code: string; iso2: string; name_en: string; name_zh: string; region: string;
    latitude: number; longitude: number;
    latest_imports_usd: number | null;   // sum of tracked products' imports in latest year with data
    latest_year: number | null;
    yoy_growth_pct: number | null;       // latest year vs previous year, summed imports
    opportunity_score: number | null;    // average default-weight market score across products (0-100)
    macro_growth_pct: number | null;     // latest real GDP growth %
  }];
  demand_trends: [{ year: number; total_imports_usd: number }];   // sum across tracked markets & products
  top_products: [{
    product_id: number; hs_code: string; name_en: string; name_zh: string; category: string;
    total_imports_usd: number; latest_year: number | null;
    cagr_pct: number | null; yoy_growth_pct: number | null;
    opportunity_score: number;          // 0-100, product discovery default weights
    avg_market_score: number | null; top_market_code: string | null; top_market_name: string | null;
  }];
  recent_agent_runs: AgentExecution[];  // latest 8
  data_sources_updated_at: string | null;
}
```

---

## 6. Product Discovery (Product Discovery Agent service)

### `GET /products/opportunities` (Public)
Query: `category?`, `limit` (default 10, max 50), `w_size` (0.30), `w_growth` (0.30), `w_momentum` (0.20), `w_market` (0.20).
Response:
```ts
{
  weights: { size: number; growth: number; momentum: number; market: number }; // normalized, sum = 1
  results: [{
    product_id: number; hs_code: string; name_en: string; name_zh: string; category: string;
    total_imports_usd: number; latest_year: number | null;
    cagr_pct: number | null;            // CAGR of summed imports, first..last available year (null if < 3 years)
    yoy_growth_pct: number | null;      // latest year vs previous
    avg_market_score: number | null;    // average market score across evaluated markets
    best_market: { code: string; name_en: string; name_zh: string; score: number } | null;
    opportunity_score: number;          // 0-100
    breakdown: { size: number; growth: number; momentum: number; market: number }; // normalized 0-100 per component
    rank: number;
  }];
  total: number;                       // number of products matching the filter (before limit)
  methodology: string;
  sources: SourceRef[];
  generated_at: string;
}
```
`GET /products/opportunities` must be registered **before** `GET /products/{id}` in FastAPI.

---

## 7. Market Intelligence (Market Intelligence Agent service)

### `POST /markets/score` (Public)
```ts
// request
{
  product_id?: number; hs_code?: string;           // one of them required (product_id wins)
  country_codes?: string[];                        // ISO3 list; default = every country with trade data
  weights?: {                                      // defaults shown; normalized server-side
    market_size?: 0.25; growth?: 0.25; momentum?: 0.15;
    economic_strength?: 0.15; openness?: 0.10; stability?: 0.10;
  };
  window_years?: number;                           // default 5 (range 3..10)
}
// response
{
  product: { id: number; hs_code: string; name_en: string; name_zh: string; category: string };
  weights: { market_size: number; growth: number; momentum: number; economic_strength: number; openness: number; stability: number };
  window_years: number;
  results: [{
    country_code: string; country_name: string; name_zh: string; iso2: string; region: string;
    latitude: number; longitude: number;
    rank: number; score: number;                     // 0-100
    grade: "A" | "B" | "C" | "D";                    // A>=75, B>=60, C>=45, else D
    latest_year: number; latest_imports_usd: number;
    import_cagr_pct: number | null; latest_yoy_pct: number | null;
    import_series: { year: number; value: number }[];
    components: {
      [K in "market_size"|"growth"|"momentum"|"economic_strength"|"openness"|"stability"]: {
        raw: number | null; unit: string; normalized: number; weight: number; contribution: number;
        explanation: string; missing_data: boolean;
      }
    };
    explanation: string;                             // 2-3 sentence deterministic narrative
    sources: SourceRef[];
  }];
  excluded: { country_code: string; reason: string }[];
  methodology: string;
  generated_at: string;
  sources: SourceRef[];
}
```
**Scoring formulas (deterministic, documented in response `methodology`)**
- Candidates: countries with ≥ 2 annual import observations for the product (latest year within the product's latest available year). Countries requested but lacking data are listed in `excluded`.
- `market_size`: raw = latest import value USD. Normalized = min-max across candidates of `log10(1 + value)` × 100.
- `growth`: raw = CAGR % from the first to last observation inside the `window_years` window (needs ≥ 3 points, else null). Normalized = min-max across candidates (missing → 25, `missing_data: true`).
- `momentum`: raw = mean of year-over-year growth rates over the last up to 3 YoY changes. Normalized = min-max (missing → 25).
- `economic_strength`: raw = latest World Bank GDP per capita (current US$). Normalized = min-max of `log10(1 + value)` (missing → 50).
- `openness`: raw = latest World Bank imports of goods & services (% of GDP). Normalized = min-max (missing → 50).
- `stability`: raw = latest CPI inflation % (World Bank). Normalized = `100 × max(0, 1 − |inflation| / 25)` (missing → 50).
- Min-max with all-equal values → 50. `contribution = normalized × weight`; `score = Σ contribution`.
- Grade: A ≥ 75, B ≥ 60, C ≥ 45, else D. `rank` = 1 for highest score.

### `GET /markets/{country_code}/profile?product_id=` (Public) →
```ts
{
  country: Country;
  indicators: { indicator_code: string; indicator_name: string; year: number; value: number; source: string }[];
  product: Product | null;
  import_series: { year: number; value: number }[];        // empty when product_id omitted
  top_products: { product_id: number; hs_code: string; name_en: string; name_zh: string; latest_imports_usd: number; latest_year: number }[];
  sources: SourceRef[];
}
```

---

## 8. Trade Intelligence (Agent 8 service)

### `GET /trade/series?product_id=&country_code=` (Public) →
```ts
{
  product_id: number; hs_code: string; product_name_en: string; product_name_zh: string;
  country_code: string; country_name: string;
  unit: "USD"; frequency: "annual";
  series: { year: number; value: number; net_weight_kg: number | null; quantity: number | null }[];
  source: SourceRef; notes: string[];
}
```
404 if product not found; empty `series` (200) if no observations for the pair.

### `GET /trade/flows?product_id=&year=` (Public) → `year` optional (defaults to latest year with data)
```ts
{ product_id: number; hs_code: string; year: number | null; total_imports_usd: number;
  flows: { country_code: string; country_name: string; name_zh: string; value: number; share_pct: number }[] }
```

### `GET /trade/hs-mapping?q=` (Public; `q` optional → all products)
```ts
{ items: [{ product_id: number; hs_code: string; name_en: string; name_zh: string; category: string;
            chapter: string; description_en: string; description_zh: string;
            official_lookup: { name: string; url: string }[] }] }
```
`official_lookup` links to official tariff/nomenclature portals only; **no tariff rates are ever invented**.

---

## 9. Demand Forecasting (Agent 3 service)

### `GET /forecast/options` (Public) →
```ts
{
  products: { id: number; hs_code: string; name_en: string; name_zh: string }[];
  markets: { code: string; name_en: string; name_zh: string; has_data: boolean }[];
  models: { key: ModelKey | "best"; label: string; description: string }[];
  default_model: "best";
}
```

### `POST /forecast` (Public; persisted to `forecast_results`)
Request: `{ "product_id": number, "country_code": string, "model"?: ModelKey | "best", "horizon"?: number }` (`horizon` 1..5, default 3; `model` default `"best"`).
Response:
```ts
{
  id: number | null;
  product: { id: number; hs_code: string; name_en: string; name_zh: string };
  country: { code: string; name_en: string; name_zh: string };
  model_requested: string; model_used: ModelKey; model_label: string;
  frequency: "annual"; unit: "USD";
  history: { year: number; value: number }[];
  forecast: { year: number; value: number; lower: number; upper: number }[];
  metrics: { mae: number | null; rmse: number | null; wape_pct: number | null };  // held-out evaluation for this series/model
  backtest: { year: number; actual: number; predicted: number }[];
  model_comparison: { model: ModelKey; label: string; mae: number | null; rmse: number | null; wape_pct: number | null; rank: number | null; is_selected: boolean }[];
  uncertainty: { level: 90; method: string; supported: boolean };
  feature_importance: { feature: string; importance: number }[] | null;
  limitations: string[];
  interpretation: string;
  sources: SourceRef[];
  generated_at: string;
  cached: boolean;
}
```
- 404 if product/country missing. 422 if the series has fewer than 3 observations.
- `model="best"` selects the model with the lowest validation WAPE from the training evaluation (fallback by history length); the actual choice is returned in `model_used`.
- `history` = all annual import observations (USD) sorted ascending. `forecast` covers `last_year+1 .. last_year+horizon`.
- `metrics`/`backtest` evaluate the chosen model on years **after** its training window (chronological, no leakage). For `xgboost`, stored one-step predictions from the global evaluation are used for 2022–2025; other models are walk-forward refit at request time.
- `uncertainty`: 90% interval from empirical residual quantiles (10th/90th percentile of backtest log-residuals, widened by `sqrt(h)` for horizon `h`). `supported=false` when fewer than 4 backtest residuals exist (interval then falls back to a wider heuristic and this is stated in `limitations`).
- `limitations` always includes the demand-proxy disclaimer: international import statistics are a trade-based demand proxy, not direct consumer sales.

### `GET /forecast/model-performance` (Public) → global evaluation report (see `docs/MODEL_EVALUATION.md` for exact JSON)
```ts
{
  generated_at: string;
  dataset: { observations: number; series: number; year_min: number; year_max: number;
             train_years: string; validation_years: string; test_years: string };
  target: string;
  selected_model: ModelKey;
  models: { model: ModelKey; label: string;
            validation: { mae: number; rmse: number; wape_pct: number; n: number };
            test: { mae: number; rmse: number; wape_pct: number; n: number };
            rank: number; selected: boolean }[];
  xgboost_params: Record<string, unknown>;
  feature_columns: string[];
  feature_importance: { feature: string; importance: number }[];
  artifacts: { name: string; algorithm: string; trained_at: string; rows: number; path: string }[];
  notes: string[];
}
```

### `GET /forecast/export?product_id=&country_code=&model=best&horizon=3` (Public)
Returns `text/csv` (`Content-Disposition: attachment; filename="globalpilot_forecast_<HS>_<ISO3>.csv"`).
Columns: `year,actual,forecast,lower,upper,is_forecast` (values in USD; blank cells where not applicable).

---

## 10. Competitor Analysis (Agent 4 service; Auth)

```ts
interface Competitor {
  id: number; product_id: number; name: string; marketplace: string; price: number; currency: string;
  rating: number | null; reviews_count: number | null; monthly_sales: number | null;
  revenue_estimate: number | null; url: string | null;
  source_type: "demo_sample" | "user_upload"; notes: string | null; created_at: string;
}
```
- `GET /competitors?product_id=` → `Competitor[]` (the caller's own rows + `demo_sample` rows for that product; `product_id` optional → all)
- `POST /competitors` body `{ product_id, name, marketplace, price, currency, rating?, reviews_count?, monthly_sales?, revenue_estimate?, url?, notes? }` → 201 `Competitor` (`source_type: "user_upload"`)
- `PATCH /competitors/{id}` (own rows only, 403/404 otherwise) → `Competitor`
- `DELETE /competitors/{id}` (own rows only) → 204
- `POST /competitors/import?product_id={id}` multipart `file` (CSV header: `name,marketplace,price,currency,rating,reviews_count,monthly_sales,revenue_estimate,url,notes`; only `name,marketplace,price,currency` required) → `{ "imported": number, "skipped": number, "errors": [{ "row": number, "message": string }] }` (max 2 MB / 500 rows)
- `GET /competitors/export?product_id=` → CSV of visible rows
- `POST /competitors/analyze` body `{ product_id: number, target_price?: number, include_demo?: boolean (default true), currency?: string (default "USD") }` →
```ts
{
  product: { id, hs_code, name_en, name_zh };
  count: number; currency: string;
  stats: { min_price: number; max_price: number; median_price: number; mean_price: number; price_std: number;
           avg_rating: number | null; avg_reviews: number | null; total_monthly_sales: number | null; converted_records: number };
  price_bands: { band: "budget" | "mid" | "premium"; min: number | null; max: number | null; count: number; share_pct: number }[];
  positioning: { competitor_id: number; name: string; marketplace: string; price: number; price_index: number;
                 tier: "budget" | "mid" | "premium"; rating: number | null; reviews_count: number | null;
                 monthly_sales: number | null; value_score: number | null; source_type: string }[];
  opportunities: string[];
  evidence: { label: string; value: string; source: string }[];
  sources: SourceRef[]; disclaimer: string; generated_at: string;
}
```
Prices are converted to `currency` using stored FX rates (USD-based cross rates) when a record's currency differs; `converted_records` counts those. Bands: budget ≤ 33rd percentile, mid ≤ 66th percentile, premium above. `price_index = price / median_price × 100`. `value_score = (rating / 5) / (price / median_price) × 100` when rating exists. Opportunities are deterministic sentences derived from the statistics (never invented figures). If `count == 0` → 200 with `count: 0`, empty arrays, `stats` all null/zero and a `disclaimer` explaining there is no data. Demo records are always labeled `source_type: "demo_sample"` and stated in `disclaimer`/`evidence`.

---

## 11. Supplier Evaluation (Agent 5 service; Auth)

```ts
interface Supplier {
  id: number; product_id: number; name: string; country_code: string | null; contact: string | null;
  price_per_unit: number; currency: string; moq: number | null; lead_time_days: number;
  on_time_rate_pct: number | null; defect_rate_pct: number | null; certifications: string | null;
  verification_status: "demo_sample" | "user_provided" | "document_verified";
  verified_source: string | null; notes: string | null; created_at: string;
}
```
- `GET /suppliers?product_id=` (own + demo_sample), `POST /suppliers` (`product_id, name, price_per_unit, currency, lead_time_days` required; optional `country_code, contact, moq, on_time_rate_pct, defect_rate_pct, certifications, verified_source (url/document reference), notes, verification_status ("user_provided"|"document_verified")`), `PATCH /suppliers/{id}`, `DELETE /suppliers/{id}` (own rows only).
- `POST /suppliers/import?product_id={id}` multipart CSV (`name,price_per_unit,currency,lead_time_days,country_code,contact,moq,on_time_rate_pct,defect_rate_pct,certifications,verified_source,notes`) → same import result shape.
- `GET /suppliers/export?product_id=` → CSV.
- `POST /suppliers/evaluate` body `{ product_id: number, weights?: { price?: 0.30, delivery?: 0.20, reliability?: 0.30, quality?: 0.20 }, include_demo?: boolean (default true), supplier_ids?: number[] }` →
```ts
{
  product: { id, hs_code, name_en, name_zh };
  weights: { price: number; delivery: number; reliability: number; quality: number };
  results: [{
    rank: number; supplier_id: number; name: string; country_code: string | null; total_score: number; grade: "A"|"B"|"C"|"D";
    verification_status: string;
    components: {
      price:       { raw: number; unit: string; raw_usd: number; normalized: number; weight: number; contribution: number; explanation: string; missing_data: boolean };
      delivery:    { raw: number; unit: string; normalized: number; weight: number; contribution: number; explanation: string; missing_data: boolean };
      reliability: { raw: number | null; unit: string; normalized: number; weight: number; contribution: number; explanation: string; missing_data: boolean };
      quality:     { raw: number | null; unit: string; normalized: number; weight: number; contribution: number; explanation: string; missing_data: boolean };
    };
    flags: string[];   // e.g. "demo_sample", "unverified_supplier", "missing_defect_rate"
  }];
  assumptions: string[]; evidence: { label: string; value: string; source: string }[];
  sources: SourceRef[]; disclaimer: string; generated_at: string;
}
```
**Formulas:** all prices converted to USD via stored FX rates. `price.normalized = min_price_usd / price_usd × 100`; `delivery.normalized = min_lead_time / lead_time_days × 100`; `reliability.normalized = on_time_rate_pct` (missing → 50, flagged); `quality.normalized = 100 − defect_rate_pct` (missing → 50, flagged). `total_score = Σ normalized × weight`. Grade: A ≥ 80, B ≥ 65, C ≥ 50, else D. Records with `verification_status != "document_verified"` receive an `unverified_supplier` flag. Suppliers with `include_demo=false` exclude `demo_sample`. If no suppliers → 200 with empty `results` and explanatory `disclaimer`.

---

## 12. Profitability Analysis (Agent 6 service)

### `POST /profitability/calculate` (Public) → 200
Request (all money values are **per unit**; `unit_cost` is in CNY; everything else in `currency`):
```ts
{
  product_id?: number; scenario_name?: string;
  unit_cost: number;                         // CNY, required, > 0
  currency?: Currency;                       // selling currency, default "USD"
  exchange_rate?: number;                    // units of `currency` per 1 CNY; optional → auto from FX table
  selling_price: number;                     // in `currency`, required, > 0
  freight_per_unit?: number;                 // default 0, in `currency`
  duty_rate_pct?: number;                    // default 0 (applies to unit_cost converted to `currency`)
  platform_fee_pct?: number;                 // default 8
  payment_fee_pct?: number;                  // default 2.5
  marketing_per_unit?: number;               // default 0
  other_per_unit?: number;                   // default 0
  units_per_month?: number;                  // default 100
  quantity?: number;                         // optional order quantity for `order` totals
  save?: boolean;                            // Auth only: persist as profitability scenario when true
  project_id?: number;
}
```
Response:
```ts
{
  saving_id: number | null;
  inputs: { product_id: number | null; scenario_name: string | null; unit_cost_cny: number; currency: string;
            exchange_rate: number; exchange_rate_source: string; selling_price: number; freight_per_unit: number;
            duty_rate_pct: number; platform_fee_pct: number; payment_fee_pct: number; marketing_per_unit: number;
            other_per_unit: number; units_per_month: number; quantity: number };
  per_unit: { selling_price: number; unit_cost_cny: number; unit_cost_selling: number; freight: number; duty: number;
              platform_fee: number; payment_fee: number; marketing: number; other_costs: number;
              landed_cost: number; total_cost: number; profit: number; profit_margin_pct: number;
              roi_pct: number | null; break_even_price: number | null; };
  monthly: { units: number; revenue: number; total_cost: number; profit: number };
  order: { units: number; revenue: number; total_cost: number; profit: number };
  currency: string;
  classification: { verified: string[]; estimated: string[]; note: string };
  assumptions: string[]; warnings: string[]; generated_at: string;
}
```
`currency` must be one of the currencies stored in the FX table (`GET /fx/currencies`); unsupported currencies return **400** even when `exchange_rate` is provided manually. Monthly/order totals are derived from the rounded per-unit values so displayed numbers reconcile exactly.

**Formulas:** `unit_cost_selling = unit_cost_cny × exchange_rate`; `duty = duty_rate_pct/100 × unit_cost_selling`; `landed_cost = unit_cost_selling + freight + duty`; `platform_fee = selling_price × platform_fee_pct/100`; `payment_fee = selling_price × payment_fee_pct/100`; `total_cost = landed_cost + platform_fee + payment_fee + marketing + other_costs`; `profit = selling_price − total_cost`; `profit_margin_pct = profit / selling_price × 100`; `roi_pct = profit / total_cost × 100`; `break_even_price = (landed_cost + marketing + other) / (1 − (platform_fee_pct + payment_fee_pct)/100)` (null if fee rates sum ≥ 100). Monthly/order totals = per-unit × units. Warnings are added when margin < 0, duty rate is 0 ("duty not provided — verify official tariff"), or FX was auto-estimated.

### `POST /profitability/compare` (Public)
Request: `{ "scenarios": [ { "name": "Conservative", ...same fields as calculate (name instead of scenario_name) } ] }` (2–6 scenarios, same currency required → 422 otherwise).
Response: `{ "currency": string; "scenarios": [ { "name": string; ...ProfitabilityResponse } ]; "best_scenario": string | null; "comparison_basis": "highest profit per unit (ties broken by profit margin)"; "generated_at": string }`

### Saved scenarios (Auth)
- `GET /profitability/scenarios?project_id=` → `{ id, user_id, project_id, name, inputs, outputs, created_at }[]` ([] if project filter and none)
- `POST /profitability/scenarios` body `{ name, product_id?, project_id?, inputs: { unit_cost, currency, selling_price, ... } }` → 201 recomputed saved scenario
- `DELETE /profitability/scenarios/{id}` (own only) → 204

---

## 13. Localized Marketing Studio (Agent 7 service)

### `POST /marketing/generate` (Public)
Request: `{ product_id: number, market_country_code: string, language?: Language (default "en"), channel?: "marketplace"|"social"|"search"|"email" (default "marketplace"), tone?: "professional"|"friendly"|"premium" (default "professional"), features?: string[], use_llm?: AuthMode (default "auto") }`
Response:
```ts
{
  product: { id: number; hs_code: string; name_en: string; name_zh: string; category: string };
  market: { code: string; name_en: string; name_zh: string };
  language: Language; language_label: string; channel: string; tone: string;
  mode: "offline" | "llm"; model: string | null;
  listing: {
    title: string; bullet_points: string[]; description: string;
    seo_keywords: string[]; ad_headlines: string[]; ad_descriptions: string[];
    campaign_ideas: { name: string; channel: string; objective: string; concept: string }[];
    hashtags: string[];
  };
  local_notes: string[]; sources: SourceRef[]; disclaimer: string; generated_at: string;
}
```
Offline mode produces complete localized copy from deterministic templates in `en`, `zh`, `es`, `fr`, `de`, `ar` (product/market facts come from the database; nothing about performance is invented). LLM mode is used only when configured and `use_llm != false`; on LLM failure the response falls back to offline with a note in `disclaimer` and `mode: "offline"`.

---

## 14. AI Research Assistant (Public)

### `POST /assistant/chat`
Request: `{ "message": string (1..1000), "project_id"?: number, "product_id"?: number, "market_code"?: string, "history"?: { "role": "user"|"assistant", "content": string }[] (max 10), "use_llm"?: AuthMode }`
Response:
```ts
{
  answer: string; mode: "offline" | "llm"; model: string | null;
  intent: "market" | "forecast" | "profitability" | "suppliers" | "competitors" | "trade_rules" | "hs_code" | "products" | "marketing" | "help" | "general";
  citations: { title: string; source: string; detail: string; url: string | null; data_year?: number | null }[];
  evidence: { label: string; value: string; source: string }[];
  suggestions: string[]; limitations: string[]; generated_at: string;
}
```
- Offline mode answers deterministically from database/ML results for the detected intent and selected context (product/market defaults are resolved when omitted). Every numeric claim comes with a citation/evidence entry.
- Questions asking for tariff rates, legal advice or data that is unavailable receive an honest "not available / not verified" answer with official lookup links — never invented numbers.
- LLM mode receives the same grounded evidence as context and must not add unsupported numbers; on failure it falls back to offline with `mode: "offline"` and a limitation note.

---

## 15. Central Orchestrator & Reports

### `POST /agents/report` (Optional auth)
Request:
```ts
{
  project_id?: number;                     // if authenticated and given, linked to the saved report
  product_id: number;
  country_codes?: string[];                // default: top 5 markets by market score
  target_market?: string;                  // default: rank-1 market from the scoring result
  market_weights?: { market_size?, growth?, momentum?, economic_strength?, openness?, stability? };
  supplier_weights?: { price?, delivery?, reliability?, quality? };
  pricing?: {                              // optional; when omitted the profitability section is {"status":"not_provided"}
    unit_cost: number; selling_price: number; currency?: string; exchange_rate?: number;
    freight_per_unit?: number; duty_rate_pct?: number; platform_fee_pct?: number;
    payment_fee_pct?: number; marketing_per_unit?: number; other_per_unit?: number; units_per_month?: number;
  };
  marketing?: { language?: Language; channel?: string; tone?: string; features?: string[] };
  research_question?: string;
  include_demo_data?: boolean;             // default true (demo suppliers/competitors are labeled)
  use_llm?: AuthMode;                      // default "auto"
  forecast_model?: ModelKey | "best";      // default "best"
  forecast_horizon?: number;               // default 3
}
```
Response (this exact JSON is stored in `ai_reports.report_json` when saved):
```ts
{
  id: number | null; title: string; generated_at: string; status: "completed" | "partial";
  product: Product;
  target_market: { code: string; name_en: string; name_zh: string } | null;
  executive_summary: string[];
  market_analysis: MarketScoreResponse;                       // same shape as POST /markets/score
  forecast: ForecastResponse;                                 // same shape as POST /forecast
  trade_intelligence: {
    hs_mapping: { hs_code: string; name_en: string; name_zh: string; official_lookup: { name: string; url: string }[] };
    top_importers: { country_code: string; country_name: string; value: number; share_pct: number }[];
    constraints: string[]; notes: string[];
  };
  competitors: CompetitorAnalysis | { status: "not_provided" } | { status: "no_data"; disclaimer: string };
  suppliers: SupplierEvaluation | { status: "not_provided" } | { status: "no_data"; disclaimer: string };
  profitability: ProfitabilityResponse | { status: "not_provided"; message: string };
  marketing: MarketingResponse;
  research_assistant: { question: string; answer: string; citations: Citation[] } | null;
  recommendations: { title: string; detail: string; priority: "high" | "medium" | "low"; basis: string[] }[];
  assumptions: string[]; limitations: string[];
  data_sources: SourceRef[];
  agent_runs: { agent_key: string; agent_name: string; status: "completed" | "skipped" | "failed";
                duration_ms: number; summary: string; data_sources: string[]; error: string | null }[];
}
```
`agent_runs` covers the orchestrator + the 8 agents in execution order (exactly 9 entries; the optional research question is a service call inside the orchestrator and is not listed there). Competitor/supplier sections for anonymous callers or callers without their own records use `demo_sample` data for the product **only when `include_demo_data` is true** (default), and the section's `disclaimer`/`evidence` explicitly states that the dataset is demo sample data. With `include_demo_data: false` and no user records, the section is `{"status":"no_data", ...}`. Optional auth semantics: if the `Authorization` header is missing **or invalid/expired**, the request is processed anonymously (report preview with `id: null`, nothing saved). Agent failures are isolated: the report still returns 200 with `status: "partial"`, the failed run has `status: "failed"` and an `error` message, and dependent agents are `skipped`. An invalid `target_market` therefore yields a partial report rather than an HTTP error.

### Reports (Auth)
- `GET /reports` → `{ id, title, product_id, product_name, market_code, market_name, status, created_at }[]` (own reports; admins see all reports)
- `GET /reports/{id}` → full stored report JSON (owner or admin; 404 otherwise)
- `GET /reports/{id}/pdf` → `application/pdf` (owner or admin; PDF contains executive summary, assumptions, market table, forecast chart + table, profitability, suppliers, competitors, marketing summary, recommendations, data sources, limitations, disclaimers)
- `DELETE /reports/{id}` → 204 (owner or admin)

---

## 16. Agents

### `GET /agents` (Public) →
```ts
[{
  key: "orchestrator" | "product_discovery" | "market_intelligence" | "demand_forecasting" |
       "competitor_analysis" | "supplier_evaluation" | "profitability_analysis" |
       "localized_marketing" | "trade_intelligence";
  name: string; name_zh: string; role_label: string; description: string;
  capabilities: string[];
  inputs: { name: string; type: string; required: boolean; description: string }[];
  outputs: { name: string; type: string; description: string }[];
  data_sources: string[]; llm_optional: boolean; status: "ready";
}]
```

### `GET /agents/executions?limit=20&agent_key=` (Public) → `AgentExecution[]` (newest first, max 100)

### `POST /agents/run` (Public; competitor/supplier keys need Auth)
Request: `{ "agent_key": AgentKey (not "orchestrator"), "input": { ...agent specific... } }`
Inputs: `product_discovery: { category?, limit?, weights? }`; `market_intelligence: { product_id, country_codes?, weights?, window_years? }`; `demand_forecasting: { product_id, country_code, model?, horizon? }`; `competitor_analysis: { product_id, target_price?, include_demo? }`; `supplier_evaluation: { product_id, weights?, include_demo? }`; `profitability_analysis: { ...calculate fields }`; `localized_marketing: { product_id, market_country_code, language?, channel?, tone?, features?, use_llm? }`; `trade_intelligence: { product_id, country_code?, year? }`.
Response: `{ "agent_key": string, "status": "completed", "elapsed_ms": number, "output": object, "sources": SourceRef[] }`. Logs an `agent_executions` row.

---

## 17. Administration (Admin)

- `GET /admin/stats` → `{ users, active_users, admins, products, countries, trade_observations, country_indicators, reports, agent_executions, suppliers, competitors, forecasts, data_sources }`
- `GET /admin/data-sources` → `{ id, key, name, organization, url, license, description, last_refreshed_at, record_count, status: "ready"|"stale"|"running"|"error", notes, updated_at }[]`
- `POST /admin/data-sources/{key}/refresh` (key ∈ `worldbank` | `fx` | `comtrade`) → 200 `{ "source": DataSource, "message": string, "rows_updated": number | null }`. `worldbank` and `fx` refresh synchronously from the live APIs (and update the DB). `comtrade` downloads the full trade panel in a background task (status becomes `running`, then `ready` or `error`; poll `GET /admin/data-sources`). If the upstream API is unreachable the response is 502 with `detail` and the source `status` is set to `error`.
- `GET /admin/users` → `{ "items": User[], "total": number }`
- `PATCH /admin/users/{id}` body `{ is_active?: boolean, role?: "user"|"admin" }` → `User` (cannot deactivate/demote yourself → 400)
- `GET /admin/config` → `{ app_name, version, env, demo_mode, database_backend, llm: { configured: boolean, enabled: boolean, provider: "deepseek", model: string, base_url_masked: string, temperature: number, timeout_seconds: number }, rate_limit_enabled: boolean, model_artifacts: { name, algorithm, trained_at, rows, metrics: Record<string, unknown> }[], settings: { key, value, description, editable }[] }`
- `PATCH /admin/settings` body `{ llm_enabled?: boolean, llm_temperature?: number (0..1.5), llm_model?: string }` → updated config (same shape as GET /admin/config). API keys are **never** stored in the database or returned by the API; they are read from environment variables only.

---

## 18. Rate limits

In-memory sliding-window limiter keyed by client IP. `X-Forwarded-For` (first entry) is only honoured when the server runs with `TRUST_PROXY_HEADERS=true` (behind a trusted reverse proxy); otherwise the socket peer address is used so clients cannot bypass limits with a spoofed header. When exceeded → 429 with `Retry-After` header and `{"detail": "Rate limit exceeded. Try again shortly."}`.
- `/api/v1/auth/*`: 20 requests / minute
- `/api/v1/assistant/*`, `/api/v1/marketing/*`, `/api/v1/agents/report`: 30 requests / minute
- everything else: 240 requests / minute
Disable with `RATE_LIMIT_ENABLED=false`. Health checks are never limited.

---

## 19. Frontend integration notes

- API base URL: `process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000/api/v1"`.
- Store the JWT in `localStorage` (`gp_token`) and/or cookie; attach `Authorization` when present; clear on 401.
- CSV/PDF downloads: use `fetch` with the `Authorization` header and convert the response to a Blob (do not rely on `<a href>` for authenticated files).
- World map asset: `frontend/public/geo/world-countries.geojson` (Natural Earth 1:110m, public domain). Each feature's `properties` includes `ISO_A3`, `ADMIN`, `NAME_ZH`, `LABEL_X`, `LABEL_Y`. For ECharts, register a copy of the GeoJSON with `properties.name = properties.ISO_A3` and use `nameProperty: "name"`; join with `/dashboard/overview.market_map[].code` or `/markets/score` results.
- Offline demo mode: every analysis, forecast, agent, report, assistant answer and marketing generation works without any LLM key. The UI should display the `mode` ("offline" / "llm") returned by the API.
- The frontend must never invent data: all numbers come from API responses; loading, empty and error states are required for every data view.
