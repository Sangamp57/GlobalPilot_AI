# Demand Forecasting — Model Design & Evaluation

This document reports the genuine training and evaluation results produced by `backend/scripts/train_forecast.py`. The machine-readable source is `backend/ml/artifacts/evaluation_report.json`; charts are in `backend/ml/artifacts/charts/`.

## 1. Problem framing

- **Target:** annual import value (current USD) for one HS4 product in one market — the best openly available **demand proxy**.
- **Why imports?** Consumer-sales data for cross-border e-commerce is proprietary; UN Comtrade import statistics are public, consistent and comparable across 40 economies. They measure trade demand, not retail sales, and the application states this limitation everywhere a forecast appears.
- **Panel:** 20 HS4 products × 40 markets × 11 years (2015–2025) = 8 720 observations, 800 series.
- **Task:** one-step-ahead forecasting of the next year's imports for each series, with chronological evaluation, and recursive multi-year forecasts in production (horizon 1–5).

## 2. Models compared

| Key | Model | Description |
| --- | --- | --- |
| `naive` | Naive (last value) | Forecast equals the latest observation |
| `seasonal_naive` | Seasonal naive (lag 2) | Forecast equals the value two years earlier (2-year cycle proxy for annual data) |
| `moving_average` | Moving average (3 years) | Mean of the last three observations |
| `linear_trend` | Log-linear trend | OLS trend on log values, extrapolated and capped at 5× historical max / 0.2× historical min |
| `xgboost` | XGBoost (pooled lag features) | `XGBRegressor` trained on pooled features across all series; predicts log-growth over the previous year |

### XGBoost features (14, all derived only from years ≤ t−1)

`lag1, lag2, lag3` (log values), `growth1, growth2, growth3` (log differences), `growth_mean2, growth_mean3`, `roll_mean3, roll_std3`, `level` (= lag1), `dev_from_mean` (lag1 − 3-year mean), `product_growth` and `country_growth` (cross-sectional mean log-growth of the same product / market in that origin year).

### Hyperparameters (selected on validation WAPE via a small grid; test never used for tuning)

`n_estimators=300, max_depth=2, learning_rate=0.03, subsample=0.85, colsample_bytree=0.80, min_child_weight=20, reg_lambda=2.0, random_state=42, tree_method=hist, objective=reg:squarederror`. Predicted log-growth is shrunk by **0.4** toward the naive forecast (variance reduction, also chosen on validation) and bounded to [−60 %, +60 %] per year.

## 3. Workflow and evaluation protocol (no leakage)

```mermaid
%% GlobalPilot AI — Machine Learning Workflow
%% Rendered in docs/MODEL_EVALUATION.md and docs/diagrams/README.md
flowchart LR
  CSV["Historical trade data<br/>trade_statistics.csv<br/>8,720 annual import values<br/>800 series = 20 HS4 products × 40 markets<br/>2015–2025"]

  subgraph FE["1 · Feature engineering — app/ml/train.py"]
    direction TB
    F1["Per series and target year t: keep rows<br/>with ≥ 2 consecutive prior years"]
    F2["14 features from years ≤ t−1 only<br/>lag1–3 · growth1–3 · growth means<br/>rolling mean and std · level · deviation<br/>product and country cross-sectional growth"]
    F3["Target: log-growth = ln value at t − lag1"]
    F1 --> F2 --> F3
  end

  subgraph SP["2 · Chronological splits"]
    direction TB
    A1["Train ≤ 2021<br/>4,000 feature rows<br/>→ validation rows 2022–2023 · 1,600"]
    A2["Train ≤ 2023<br/>5,600 feature rows<br/>→ test rows 2024–2025 · 1,520"]
    A3["Train ≤ 2025<br/>7,120 feature rows<br/>→ production model"]
  end

  subgraph MD["3 · Candidate models"]
    direction TB
    M1["Baselines<br/>naive · seasonal naive lag 2<br/>moving average 3 years · log-linear trend"]
    M2["XGBoost on pooled features<br/>300 trees · depth 2 · lr 0.03 · histogram<br/>log-growth shrinkage 0.4 · growth bound ±60%"]
  end

  subgraph EV["4 · Evaluation and selection"]
    direction TB
    E1["Validation WAPE · USD scale<br/>XGBoost 12.791% ranked 1<br/>naive 13.057% · MA 16.044%<br/>trend 16.057% · seasonal 20.267%"]
    E2["Test reported once<br/>XGBoost WAPE 13.851% · MAE 364.5M · RMSE 3.088B<br/>naive 14.585%"]
    E3["Selected model: XGBoost<br/>lowest validation WAPE only"]
    E1 --> E3 --> E2
  end

  subgraph AF["5 · Artefacts and runtime"]
    direction TB
    ART["backend/ml/artifacts<br/>forecast_artifacts.joblib · evaluation_report.json · 4 charts<br/>xgboost.val · xgboost.test · xgboost.full<br/>held-out predictions · residual quantiles q10/q90"]
    RT["POST /api/v1/forecast<br/>history + recursive forecast 1–5 years<br/>90% intervals · backtest table<br/>model comparison · CSV export"]
    ART --> RT
  end

  CSV --> FE
  FE --> SP
  SP --> MD
  MD --> EV
  EV --> AF

  classDef data fill:#e3f5f1,stroke:#0d9488,color:#0f1e3d
  classDef win fill:#e8efff,stroke:#2563eb,color:#0f1e3d
  class CSV,ART data
  class E3 win
```

| Split | Years | XGBoost model used | Rows |
| --- | --- | --- | --- |
| Train (validation model) | 2015–2021 | `xgboost.val` (4 000 feature rows) | — |
| Validation | 2022–2023 | trained ≤ 2021, one-step-ahead | 1 600 series-years |
| Train (test model) | 2015–2023 | `xgboost.test` (5 600 feature rows) | — |
| Test | 2024–2025 | trained ≤ 2023, one-step-ahead | 1 520 series-years |
| Production | 2015–2025 | `xgboost.full` (7 120 feature rows) | — |

- Features for target year *t* use only observations up to *t−1*; the target (log-growth at *t*) is never in the features.
- Baselines are computed per series per target year from the actual history before *t*.
- 2024–2025 rows exclude the two markets without 2024/2025 data (ARE, VNM).
- Metrics on the original USD scale: **MAE**, **RMSE**, **WAPE = Σ|actual − predicted| / Σactual × 100**.
- Model selection: lowest **validation WAPE** only. Test metrics were computed once after selection.

## 4. Results

### Model comparison

| Model | Val MAE (USD) | Val RMSE (USD) | Val WAPE | Test MAE (USD) | Test RMSE (USD) | Test WAPE | Val rank |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| **XGBoost (selected)** | **302,013,700** | 1,329,170,987 | **12.791 %** | **364,458,843** | **3,087,958,856** | **13.851 %** | **1** |
| Naive (last value) | 308,300,143 | **1,328,399,768** | 13.057 % | 383,769,896 | 3,289,250,126 | 14.585 % | 2 |
| Moving average (3) | 378,811,158 | 1,484,926,668 | 16.044 % | 453,183,075 | 3,713,440,470 | 17.223 % | 3 |
| Log-linear trend | 379,130,838 | 1,552,305,404 | 16.057 % | 466,150,590 | 3,321,261,450 | 17.716 % | 4 |
| Seasonal naive (lag 2) | 478,530,235 | 1,825,398,045 | 20.267 % | 507,992,262 | 4,207,696,484 | 19.307 % | 5 |

**Interpretation.** XGBoost achieves the best validation WAPE (12.79 %) and the best test results on all three metrics (WAPE 13.85 %, MAE 364 M, RMSE 3.09 B). The naive forecast is a strong baseline (13.06 % / 14.59 %) — annual trade levels are close to a random walk — so the improvement is modest but consistent on both held-out windows. Seasonal naive and trend models are clearly worse, confirming that simple extrapolation overfits annual trade volatility.

### Feature importance (XGBoost, normalized gain)

| Feature | Importance | Feature | Importance |
| --- | ---: | --- | ---: |
| growth2 | 0.1339 | growth3 | 0.0680 |
| growth_mean2 | 0.1069 | country_growth | 0.0649 |
| roll_std3 | 0.0790 | product_growth | 0.0626 |
| lag1 | 0.0778 | lag3 | 0.0610 |
| growth_mean3 | 0.0695 | roll_mean3 | 0.0578 |
| dev_from_mean | 0.0682 | growth1 | 0.0519 |
| level | 0.0511 | lag2 | 0.0474 |

Recent momentum (`growth2` = lag2 − lag3, i.e. the year-before-last growth known at forecast time) and smoothed momentum carry the largest weight, followed by volatility (`roll_std3`) and the latest level.

### Uncertainty calibration

90 % intervals use empirical 10th/90th percentiles of validation log-residuals (n = 1 600 each), widened by √horizon for multi-step forecasts:

| Model | q10 | q90 |
| --- | ---: | ---: |
| XGBoost | −0.212 | +0.268 |
| Naive | −0.204 | +0.289 |
| Moving average | −0.136 | +0.398 |
| Log-linear trend | −0.278 | +0.341 |
| Seasonal naive | −0.190 | +0.527 |

For example, for HS 8517 in the USA the point forecast for 2028 is US$143.97 B with a 90 % interval of US$99.72 B – US$229.01 B — intervals for 3-year horizons are necessarily wide and this is shown explicitly in the UI and PDF.

### Runtime backtests in the UI

For any product/market pair, `POST /forecast` returns the backtest for 2022–2025 from the stored held-out predictions of the selected model (the 2022–2023 rows come from the model trained ≤ 2021 and the 2024–2025 rows from the model trained ≤ 2023). For short series without stored predictions, metrics are `null` and the limitation is stated in the response.

## 5. Saved artefacts

| Artefact | Content | Size |
| --- | --- | --- |
| `backend/ml/artifacts/forecast_artifacts.joblib` | `xgboost.val`, `xgboost.test`, `xgboost.full` models, held-out per-series predictions (5 models × 2022–2025 × 800 series), residual quantiles, latest cross-sectional growth lookups, shrinkage | ≈ 0.4 MB |
| `backend/ml/artifacts/evaluation_report.json` | dataset summary, metrics for all 5 models on validation/test, hyperparameters, feature importance, residuals, artefact registry, notes | ≈ 6 KB |
| `backend/ml/artifacts/charts/model_comparison.png` | validation vs test WAPE per model | — |
| `backend/ml/artifacts/charts/actual_vs_predicted.png` | actual vs one-step-ahead predicted (log scale), selected model | — |
| `backend/ml/artifacts/charts/feature_importance.png` | normalized gain importance | — |
| `backend/ml/artifacts/charts/example_series_forecast.png` | HS 8517 in the USA: history + held-out predictions | — |

Retrain from scratch with `python backend/scripts/train_forecast.py`.

## 6. Limitations (also returned by the API)

1. Imports are a trade-based demand proxy, not direct consumer sales.
2. Annual data only — within-year seasonality cannot be estimated.
3. Realised 2024–2025 aggregates can be dominated by a few large markets; WAPE is a high-level aggregate metric and individual series errors vary.
4. Multi-step forecasts are recursive: predicted years feed the lag features of later years, so uncertainty grows with horizon (interval widening by √h is an approximation).
5. XGBoost cannot extrapolate beyond the range seen in training; predicted growth is shrunk and bounded.
6. 2025 observations are preliminary and may be revised by UN Comtrade.
7. The two markets without 2024/2025 reporting (ARE, VNM) are excluded from test metrics; forecasts for them start from their latest reported year (2023 → 2024).
