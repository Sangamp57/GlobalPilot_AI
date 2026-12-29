# Database Design

GlobalPilot AI uses SQLAlchemy 2.0 models defined in `backend/app/models/models.py`, managed by Alembic (`backend/alembic/versions/0001_initial_schema.py`). The same schema runs on **PostgreSQL 16** (Docker Compose) and **SQLite** (local development and tests). JSON columns use SQLAlchemy's generic `JSON` type so both engines work without Postgres-only types.

## Entity relationship diagram

The diagram below reflects the 18 tables, their primary keys, foreign keys and relationships exactly as implemented.

```mermaid
%% GlobalPilot AI — Entity Relationship Diagram
%% Based on backend/app/models/models.py (18 tables)
%% Rendered in docs/DATABASE.md and docs/diagrams/README.md
erDiagram
  USERS ||--o{ PROJECTS : "owns"
  USERS ||--o{ PROFITABILITY_SCENARIOS : "saves"
  USERS |o--o{ AI_REPORTS : "generates"
  USERS |o--o{ AGENT_EXECUTIONS : "triggers"
  USERS |o--o{ MARKET_SCORES : "computes"
  USERS |o--o{ SUPPLIERS : "creates"
  USERS |o--o{ COMPETITORS : "creates"
  PRODUCTS |o--o{ PROJECTS : "target product"
  COUNTRIES |o--o{ PROJECTS : "target market"
  PRODUCTS ||--o{ TRADE_STATISTICS : "product"
  COUNTRIES ||--o{ TRADE_STATISTICS : "reporter"
  COUNTRIES ||--o{ COUNTRY_INDICATORS : "has"
  PRODUCTS ||--o{ SUPPLIERS : "supplied product"
  PRODUCTS ||--o{ COMPETITORS : "competing product"
  PRODUCTS ||--o{ MARKET_SCORES : "scored product"
  COUNTRIES ||--o{ MARKET_SCORES : "ranked market"
  PRODUCTS ||--o{ FORECAST_RESULTS : "forecast product"
  COUNTRIES ||--o{ FORECAST_RESULTS : "forecast market"
  PROJECTS |o--o{ PROFITABILITY_SCENARIOS : "groups"
  PROJECTS |o--o{ AI_REPORTS : "groups"
  PROJECTS |o--o{ AGENT_EXECUTIONS : "groups"
  PRODUCTS ||--o{ AI_REPORTS : "reported product"

  USERS {
    int id PK
    string email "unique, lowercase"
    string password_hash "bcrypt"
    string full_name
    string company "nullable"
    string role "user or admin"
    string locale "en or zh"
    bool is_active
    datetime created_at
    datetime updated_at
  }
  PROJECTS {
    int id PK
    int user_id FK
    string name
    text description "nullable"
    int product_id FK "nullable"
    string market_code FK "nullable"
    datetime created_at
    datetime updated_at
  }
  PRODUCTS {
    int id PK
    string hs_code "unique HS4"
    string name_en
    string name_zh
    string category
    text description_en
    text description_zh
    string unit
    json keywords
    datetime created_at
  }
  COUNTRIES {
    string code PK "ISO3"
    string iso2
    int comtrade_code "UN M49"
    string name_en
    string name_zh
    string region
    string income_level
    string capital
    float latitude
    float longitude
  }
  TRADE_STATISTICS {
    int id PK
    int product_id FK
    string country_code FK
    int year
    string flow "M imports"
    float trade_value_usd
    float net_weight_kg "nullable"
    float quantity "nullable"
    string quantity_unit "nullable"
    string source
    datetime retrieved_at "nullable"
  }
  COUNTRY_INDICATORS {
    int id PK
    string country_code FK
    string indicator_code
    string indicator_name
    int year
    float value
    string source
    datetime retrieved_at "nullable"
  }
  FX_RATES {
    int id PK
    string base_currency "USD"
    string quote_currency
    float rate
    string rate_date
    string source
    datetime retrieved_at "nullable"
  }
  SUPPLIERS {
    int id PK
    int product_id FK
    string name
    string country_code "ISO3, not a FK"
    string contact "nullable"
    float price_per_unit
    string currency
    int moq "nullable"
    int lead_time_days
    float on_time_rate_pct "nullable"
    float defect_rate_pct "nullable"
    text certifications "nullable"
    string verification_status
    text verified_source "nullable"
    text notes "nullable"
    int created_by FK "nullable"
    datetime created_at
  }
  COMPETITORS {
    int id PK
    int product_id FK
    string name
    string marketplace
    float price
    string currency
    float rating "nullable"
    int reviews_count "nullable"
    int monthly_sales "nullable"
    float revenue_estimate "nullable"
    string url "nullable"
    string source_type "demo_sample or user_upload"
    text notes "nullable"
    int created_by FK "nullable"
    datetime created_at
  }
  MARKET_SCORES {
    int id PK
    int product_id FK
    string country_code FK
    json weights
    float score
    int rank "nullable"
    json components
    datetime computed_at
    int user_id FK "nullable"
  }
  FORECAST_RESULTS {
    int id PK
    int product_id FK
    string country_code FK
    string model_used
    int horizon
    json result_json
    float mae "nullable"
    float rmse "nullable"
    float wape_pct "nullable"
    datetime computed_at
  }
  PROFITABILITY_SCENARIOS {
    int id PK
    int user_id FK
    int project_id FK "nullable"
    string name
    json inputs
    json outputs
    datetime created_at
  }
  AI_REPORTS {
    int id PK
    int user_id FK "nullable"
    int project_id FK "nullable"
    string title
    int product_id FK
    string country_code "ISO3 target market, not a FK"
    string status "completed or partial"
    json report_json
    datetime created_at
  }
  AGENT_EXECUTIONS {
    int id PK
    int user_id FK "nullable"
    int project_id FK "nullable"
    string agent_key
    string agent_name
    string status "completed, failed or skipped"
    text summary
    json sources
    text error "nullable"
    int duration_ms
    datetime created_at
  }
  DATA_SOURCES {
    int id PK
    string key "unique"
    string name
    string organization
    string url
    string license
    text description
    datetime last_refreshed_at "nullable"
    int record_count
    string status "ready, running or error"
    text notes
    datetime updated_at
  }
  AI_CACHE {
    int id PK
    string cache_key "unique sha256"
    string kind
    string model "nullable"
    json response_json
    datetime created_at
  }
  APP_SETTINGS {
    string key PK
    json value
    datetime updated_at
  }
  ML_MODELS {
    int id PK
    string name "unique"
    string algorithm
    string version
    json metrics
    json features
    datetime trained_at "nullable"
    int rows
    string artifact_path
    bool is_active
    text notes
  }
```

## Tables

### Identity and workspace

| Table | Purpose | Key columns and constraints |
| --- | --- | --- |
| `users` | Registered sellers and administrators | `id` PK; `email` unique index (stored lowercase); `password_hash` (bcrypt); `role` check `user` or `admin`; `locale` (`en` / `zh`); `is_active` |
| `projects` | Research projects owned by a user | `user_id` FK → `users.id` (CASCADE, indexed); optional `product_id` FK → `products.id` and `market_code` FK → `countries.code` (SET NULL) |
| `profitability_scenarios` | Saved profitability scenarios | `user_id` FK → `users.id` (CASCADE); optional `project_id` FK → `projects.id` (SET NULL); `inputs` and `outputs` JSON |
| `ai_reports` | Saved orchestrator reports | nullable `user_id` FK; optional `project_id` FK; `product_id` FK → `products.id` (CASCADE); `country_code` stores the target market ISO3 (not a FK); `status` (`completed` / `partial`); `report_json` JSON; composite index `(user_id, created_at)` |
| `agent_executions` | Audit log of agent runs | nullable `user_id` and `project_id` FKs (SET NULL); `agent_key` indexed; `status` (`completed` / `failed` / `skipped`); `duration_ms`; `sources` JSON; `created_at` indexed |

### Reference data

| Table | Purpose | Key columns and constraints |
| --- | --- | --- |
| `products` | Tracked HS4 product catalog (20 rows) | `hs_code` unique index; bilingual names and descriptions; `category` indexed; `keywords` JSON |
| `countries` | Tracked economies (40 rows) | `code` ISO3 PK; `iso2`; `comtrade_code` (UN M49); bilingual names; region, income level, capital, coordinates |
| `trade_statistics` | Annual import values from UN Comtrade | `product_id` FK (CASCADE), `country_code` FK (CASCADE), `year`, `flow` (`M`), `trade_value_usd`, optional weight and quantity; unique `(product_id, country_code, year, flow)`; indexes `(product_id, country_code, year)` and `(year)`; checks `trade_value_usd >= 0` and `2000 <= year <= 2100` |
| `country_indicators` | World Bank WDI observations | `country_code` FK (CASCADE), `indicator_code`, `indicator_name`, `year`, `value`; unique `(country_code, indicator_code, year)`; composite index for lookups |
| `fx_rates` | Stored reference exchange rates (USD base, 32 currencies) | unique `(base_currency, quote_currency)`; check `rate > 0`; `rate_date`, `source`; standalone table |

### User-provided and demo datasets

| Table | Purpose | Key columns and constraints |
| --- | --- | --- |
| `suppliers` | Supplier records for evaluation | `product_id` FK (CASCADE, indexed); nullable `created_by` FK → `users.id` (SET NULL); `price_per_unit > 0`; `lead_time_days >= 0`; on-time rate and defect rate between 0 and 100 when present; `verification_status` (`demo_sample` / `user_provided` / `document_verified`); `country_code` is an ISO3 string without FK |
| `competitors` | Competitor price records | `product_id` FK (CASCADE, indexed); nullable `created_by` FK; `price >= 0`; `rating` between 0 and 5 when present; `source_type` (`demo_sample` / `user_upload`) |

### Analysis outputs

| Table | Purpose | Key columns and constraints |
| --- | --- | --- |
| `market_scores` | Baseline default-weight market score snapshots | `product_id` FK (CASCADE), `country_code` FK (CASCADE), optional `user_id` FK; `weights`, `components`, `score`, `rank`, `computed_at`; index `(product_id, country_code)` |
| `forecast_results` | Persisted forecast responses | `product_id` FK (CASCADE), `country_code` FK (CASCADE), `model_used`, `horizon`, `result_json` JSON, `mae`, `rmse`, `wape_pct`, `computed_at`; index `(product_id, country_code)` |

### Platform

| Table | Purpose | Key columns and constraints |
| --- | --- | --- |
| `data_sources` | Registry of upstream data sources | `key` unique; organization, URL, license, description, `last_refreshed_at`, `record_count`, `status` (`ready` / `running` / `error`), notes |
| `ai_cache` | Cache for optional LLM responses | `cache_key` unique index (SHA-256 of kind, model, temperature and prompts); `kind`; `model`; `response_json` JSON |
| `app_settings` | Non-secret runtime settings (LLM enabled, temperature, model name) | `key` PK; `value` JSON; API keys are never stored here |
| `ml_models` | Registry of trained model artefacts | `name` unique; `algorithm`, `version`, `metrics` JSON, `features` JSON, `trained_at`, `rows`, `artifact_path`, `is_active` |

## Relationships at a glance

- A **user** owns many **projects**, **profitability scenarios**, **reports**, **agent executions**, **competitor records** and **supplier records**; the latter five references are nullable so anonymous or system-created records (for example `demo_sample` rows) remain valid.
- A **project** optionally references one **product** and one **country**, and groups any number of **profitability scenarios**, **reports** and **agent executions**.
- A **product** has many **trade statistics**, **suppliers**, **competitors**, **market scores**, **forecast results** and **reports**.
- A **country** reports many **trade statistics** and **country indicators**, and appears in many **market scores** and **forecast results**.
- `fx_rates`, `data_sources`, `ai_cache`, `app_settings` and `ml_models` are standalone reference or cache tables with no foreign keys.
- `suppliers.country_code` and `ai_reports.country_code` intentionally store ISO3 strings without a foreign-key constraint so that user datasets and reports remain valid even if the country catalog changes.

## Migration and verification

```bash
cd backend
alembic upgrade head          # creates all 18 tables
alembic check                 # verifies there is no pending schema drift
alembic downgrade base        # removes all tables (verified)
```

- Migration revision: `2a25e8391c8c` (`alembic/versions/0001_initial_schema.py`).
- Verified against SQLite (local development, pytest suite) and PostgreSQL 16 (Docker container and the full Compose stack), including idempotent seeding by `scripts/seed.py`.
- Full column definitions, comments and indexes: `backend/app/models/models.py`.
