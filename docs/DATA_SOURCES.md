# Data Sources, Acquisition & Preprocessing

GlobalPilot AI only uses legitimate, publicly accessible data sources that require no scraping and no paid subscription. Every statistical value shown in the application can be traced to one of the sources below, and the database keeps a `data_sources` registry with record counts, licenses, timestamps and update status.

## 1. Sources

| Key | Source | Organization | Endpoint | License / terms | What we use |
| --- | --- | --- | --- | --- | --- |
| `comtrade` | UN Comtrade — International Trade Statistics (public preview API) | United Nations Statistics Division | `https://comtradeapi.un.org/public/v1/preview/C/A/HS` | UN Comtrade terms of use (free public preview; attribution required) | Annual imports (USD), reporter country, HS4 product code, partner = World, flow = imports, 2015–2025 |
| `worldbank` | World Bank World Development Indicators (API v2) | World Bank Group | `https://api.worldbank.org/v2` | CC BY 4.0 | 13 macro indicators for 40 economies, 2015–2025 |
| `fx` | Frankfurter (ECB reference rates) + ExchangeRate-API open-access endpoint | Frankfurter / European Central Bank; ExchangeRate-API | `https://api.frankfurter.app/latest?from=USD`, `https://open.er-api.com/v6/latest/USD` | ECB reference rates (public); ExchangeRate-API open access | USD-based reference rates for 32 currencies (ECB primary; non-ECB currencies such as SAR, AED, VND, NGN filled from ExchangeRate-API) |
| — | Natural Earth 1:110m Admin 0 Countries (GeoJSON) | Natural Earth | `https://cdn.jsdelivr.net/gh/nvkelso/natural-earth-vector@master/geojson/ne_110m_admin_0_countries.geojson` | Public domain | World map geometry (`frontend/public/geo/world-countries.geojson`) |

Sources **not** used: marketplace scraping, unauthorized APIs, paid data vendors, or any LLM-generated statistics. Competitor and supplier figures come exclusively from user-uploaded records or clearly labeled fictional demo sample rows.

## 2. Scope of the collected dataset

- **Products:** 20 HS4 categories across Electronics, Home Appliances, Toys & Games, Sports & Outdoor, Apparel, Footwear, Accessories, Home & Living and Beauty.
- **Markets (reporters):** 40 economies (see `backend/scripts/data/catalog.py`). 38 reported 2024 and 2025 data; the United Arab Emirates (ARE) and Vietnam (VNM) report through 2023 only.
- **Period:** 2015–2025 annual data.
- **Volume:** 8 720 trade observations = 800 product × market series (20 × 40); 5 669 World Bank indicator observations; 32 FX rates; 0 trade rows dropped during cleaning (8 720 raw = 8 720 clean).
- **Coverage check:** 40 reporters per year for 2015–2023, 38 for 2024–2025.

### World Bank indicators

`NY.GDP.MKTP.CD` GDP (current US$), `NY.GDP.PCAP.CD` GDP per capita (current US$), `NY.GDP.MKTP.KD.ZG` GDP growth (annual %), `SP.POP.TOTL` population, `FP.CPI.TOTL.ZG` CPI inflation (annual %), `NE.IMP.GNFS.ZS` imports of goods and services (% of GDP), `NE.EXP.GNFS.ZS` exports of goods and services (% of GDP), `IT.NET.USER.ZS` internet users (% of population), `SP.URB.TOTL.IN.ZS` urban population (%), `TG.VAL.TOTL.GD.ZS` trade (% of GDP), `BX.KLT.DINV.WD.GD.ZS` FDI net inflows (% of GDP), `TM.VAL.MRCH.CD.WT` merchandise imports (current US$), `TX.VAL.MRCH.CD.WT` merchandise exports (current US$).

## 3. Pipeline overview and acquisition scripts (reproducible)

```mermaid
%% GlobalPilot AI — Data Processing Pipeline
%% Rendered in docs/DATA_SOURCES.md and docs/diagrams/README.md
flowchart LR
  subgraph EXT["External sources"]
    CT["UN Comtrade<br/>public preview API"]
    WB["World Bank WDI<br/>API v2 · 13 indicators"]
    FX["Frankfurter / ECB<br/>+ ExchangeRate-API"]
    NE["Natural Earth 1:110m<br/>world GeoJSON"]
  end

  subgraph DL["1 · Acquisition — backend/scripts/data"]
    DCT["download_comtrade.py<br/>2 reporter batches × 11 years<br/>throttle 3.5 s · retry/backoff · resumable"]
    DWB["download_worldbank.py<br/>2 grouped requests"]
    DFX["download_fx.py<br/>32 currencies · per-currency source"]
  end

  RAW[("Raw cache — data/raw/ · git-ignored<br/>comtrade_A/B_YYYY.json<br/>worldbank_indicators_a/b.json · fx_latest.json")]

  subgraph BUILD["2 · Validation and preprocessing — build_dataset.py"]
    V1["Filter: flow = M · partner = 0<br/>catalog HS4 and ISO3 · years 2015–2025"]
    V2["Checks: value present, positive,<br/>≤ 5 × 10^12 USD outlier guard"]
    V3["Deduplicate product × country × year<br/>keep latest retrieval · non-positive weight → NULL"]
    V1 --> V2 --> V3
  end

  PROC[("Processed datasets — data/processed/ · committed<br/>trade_statistics.csv 8,720 rows · country_indicators.csv 5,669 rows<br/>countries.csv 40 · products.csv 20 · fx_rates.csv 32<br/>data_quality_report.json")]

  subgraph NEXT["3 · Downstream use"]
    SEED["seed.py<br/>idempotent upsert"]
    TRAIN["train_forecast.py<br/>ML artefacts"]
    QUAL["data_quality_report.json<br/>counts · dropped rows · reporter coverage"]
  end

  DB[("Database<br/>trade_statistics · country_indicators<br/>countries · products · fx_rates · data_sources")]
  ANALYTICS["Analytics layer<br/>market scoring · product discovery<br/>forecast runtime · dashboard aggregates"]
  ART[("ml/artifacts<br/>forecast_artifacts.joblib<br/>evaluation_report.json · charts")]
  ADMIN["Admin refresh endpoints<br/>worldbank / fx synchronous<br/>comtrade background"]
  MAP["ECharts world map<br/>frontend/public/geo"]

  CT --> DCT --> RAW
  WB --> DWB --> RAW
  FX --> DFX --> RAW
  RAW --> V1
  V3 --> PROC
  PROC --> QUAL
  PROC --> SEED --> DB --> ANALYTICS
  PROC --> TRAIN --> ART
  NE --> MAP
  ADMIN -.->|"live refresh"| CT
  ADMIN -.->|"live refresh"| WB
  ADMIN -.->|"live refresh"| FX
  ADMIN --> DB

  classDef ext fill:#e0f2fe,stroke:#0369a1,color:#0c2a4d
  classDef store fill:#e3f5f1,stroke:#0d9488,color:#0f1e3d
  class CT,WB,FX,NE ext
  class RAW,PROC,DB,ART store
```

All scripts are standard-library Python and write raw responses to `backend/data/raw/` (git-ignored cache) and processed CSVs to `backend/data/processed/` (committed).

```bash
cd backend

# 1) UN Comtrade panel — 2 reporter batches × 11 years = 22 requests, throttled 3.5 s, cached/resumable
python scripts/data/download_comtrade.py

# 2) World Bank WDI indicators (2 grouped requests) + country metadata is in catalog.py
python scripts/data/download_worldbank.py

# 3) FX snapshot (ECB + fallback)
python scripts/data/download_fx.py

# 4) Validate, clean, deduplicate and normalize -> processed CSVs + data_quality_report.json
python scripts/data/build_dataset.py
```

**Comtrade public-preview constraints (verified during development):** one period per request, at most 500 records per response, short-term rate limiting. The downloader therefore splits reporters into two batches (18 and 22 reporters; up to 440 records per response), uses one request per batch-year, retries `429/5xx` with exponential backoff and caches every raw response as `comtrade_<batch>_<year>.json` so re-runs are free and resumable.

## 4. Validation & preprocessing rules

Implemented in `backend/scripts/data/build_dataset.py` and recorded in `backend/data/processed/data_quality_report.json`:

1. Keep only `flowCode = M` (imports) with `partnerCode = 0` (World).
2. Product code must be one of the 20 catalog HS4 codes; reporter must map to a catalog market; `refYear` must be 2015–2025.
3. `primaryValue` must be present, positive and ≤ 5×10¹² USD (outlier guard).
4. Duplicates on `(product, country, year, flow)` are removed, keeping the most recently retrieved observation.
5. Non-positive net weight / quantity are treated as missing (`NULL`).
6. Country codes follow ISO3 (`USA`, `CHN`, …) and UN M49 reporter codes are normalized to ISO3 via the catalog.
7. World Bank: catalog countries only, years 2015–2025, missing values dropped, deduplicated on `(country, indicator, year)`.
8. FX: USD base, catalog currencies only, positive rates; date and per-currency source recorded.
9. Units: trade values in current USD (annual), weights in kg, quantities in the unit reported by Comtrade.

Processed files:

| File | Rows | Description |
| --- | --- | --- |
| `products.csv` | 20 | HS4 catalog with bilingual names, descriptions, category, keywords |
| `countries.csv` | 40 | ISO3/ISO2/M49, bilingual names, region, income level, capital, coordinates |
| `trade_statistics.csv` | 8 720 | annual import panel (product_hs, country_code, year, flow, trade_value_usd, net_weight_kg, quantity, source, retrieved_at) |
| `country_indicators.csv` | 5 669 | macro indicators (country, indicator, year, value, source, retrieved_at) |
| `fx_rates.csv` | 32 | USD-based reference rates with date and source |
| `data_quality_report.json` | — | counts, validation rules, per-year reporter coverage |

## 5. Loading into the database

```bash
python scripts/seed.py       # idempotent: reference data, FX, data-source registry, demo accounts, labeled demo datasets, ML registry, baseline market scores
```

The admin panel can refresh data live: `POST /api/v1/admin/data-sources/worldbank/refresh` and `.../fx/refresh` update synchronously; `.../comtrade/refresh` runs in the background (cached batch-years are reused, missing years are downloaded with throttling).

## 6. Known limitations & honesty notes

- UN Comtrade public preview exposes **annual** data only; monthly seasonality is not modelled. Import values include re-exports/transit as reported by the source and are a **trade-based demand proxy, not consumer retail sales**.
- 2025 values are as reported at retrieval time (December 2026) and may be preliminary/revised by the source later.
- The public preview does not return partner/reporter descriptions; names come from the GlobalPilot catalog.
- World Bank series can lag by one year for some indicators; the latest available year per country/indicator is used and shown with its year.
- FX rates are indicative reference rates from a dated snapshot (`2026-12-28` at build time) and are not transaction rates. Currencies are limited to the 32 stored in the dataset.
- The dataset does not include tariffs, legal requirements, certifications or retail prices; the platform never invents them.
- Data were retrieved on 2026-12-29 (UTC). Re-run the scripts to refresh.
