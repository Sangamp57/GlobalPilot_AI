"""Training and evaluation of demand-forecasting models on genuine UN Comtrade data.

Target: annual import value (USD) per (HS4 product, market) — a trade-based demand proxy.
Models: naive, seasonal naive (lag 2), moving average (3), log-linear trend, XGBoost.
Splits (chronological, one-step-ahead, no target leakage):
    train <= 2021 | validation 2022-2023 | test 2024-2025
Model selection: lowest validation WAPE. Test metrics are reported once.

Run:  python backend/scripts/train_forecast.py
"""

from __future__ import annotations

import json
import math
from dataclasses import dataclass
from datetime import datetime, timezone
from pathlib import Path

import joblib
import numpy as np
import pandas as pd
import xgboost as xgb

from app.core.config import ML_ARTIFACTS_DIR, PROCESSED_DIR

FEATURE_COLUMNS = [
    "lag1", "lag2", "lag3", "growth1", "growth2", "growth3",
    "growth_mean2", "growth_mean3", "roll_mean3", "roll_std3",
    "level", "dev_from_mean", "product_growth", "country_growth",
]
MODEL_KEYS = ["naive", "seasonal_naive", "moving_average", "linear_trend", "xgboost"]
MODEL_LABELS = {
    "naive": "Naive (last value)",
    "seasonal_naive": "Seasonal naive (lag 2)",
    "moving_average": "Moving average (3 years)",
    "linear_trend": "Log-linear trend",
    "xgboost": "XGBoost (pooled lag features)",
}
TRAIN_END = 2021
VAL_YEARS = (2022, 2023)
TEST_YEARS = (2024, 2025)
# Hyperparameters and the log-growth shrinkage factor were selected on validation WAPE only
# (small grid over depth, learning rate, tree count, min_child_weight and shrinkage 0.3-1.0).
XGB_PARAMS = {
    "n_estimators": 300,
    "max_depth": 2,
    "learning_rate": 0.03,
    "subsample": 0.85,
    "colsample_bytree": 0.8,
    "min_child_weight": 20,
    "reg_lambda": 2.0,
    "random_state": 42,
    "n_jobs": 2,
    "tree_method": "hist",
    "objective": "reg:squarederror",
}
XGB_GROWTH_SHRINKAGE = 0.4


@dataclass
class Metrics:
    mae: float
    rmse: float
    wape_pct: float
    n: int

    def as_dict(self) -> dict:
        return {
            "mae": round(self.mae, 2),
            "rmse": round(self.rmse, 2),
            "wape_pct": round(self.wape_pct, 3),
            "n": self.n,
        }


def compute_metrics(actual: np.ndarray, predicted: np.ndarray) -> Metrics:
    actual = np.asarray(actual, dtype=float)
    predicted = np.asarray(predicted, dtype=float)
    err = actual - predicted
    mae = float(np.mean(np.abs(err)))
    rmse = float(np.sqrt(np.mean(err**2)))
    denom = float(np.sum(np.abs(actual)))
    wape = float(np.sum(np.abs(err)) / denom * 100.0) if denom > 0 else 0.0
    return Metrics(mae=mae, rmse=rmse, wape_pct=wape, n=int(len(actual)))


def load_panel(csv_path: Path | None = None) -> pd.DataFrame:
    path = csv_path or (PROCESSED_DIR / "trade_statistics.csv")
    df = pd.read_csv(path, dtype={"product_hs": str, "country_code": str})
    df = df[df["flow"] == "M"][["product_hs", "country_code", "year", "trade_value_usd"]].copy()
    df["year"] = df["year"].astype(int)
    df["trade_value_usd"] = df["trade_value_usd"].astype(float)
    df = df[df["trade_value_usd"] > 0]
    df = df.drop_duplicates(subset=["product_hs", "country_code", "year"], keep="last")
    return df.sort_values(["product_hs", "country_code", "year"]).reset_index(drop=True)


def series_map(panel: pd.DataFrame) -> dict[str, dict[int, float]]:
    out: dict[str, dict[int, float]] = {}
    for hs, country, year, value in panel[["product_hs", "country_code", "year", "trade_value_usd"]].itertuples(index=False):
        out.setdefault(f"{hs}|{country}", {})[int(year)] = float(value)
    return out


def build_feature_frame(panel: pd.DataFrame) -> pd.DataFrame:
    """One row per (series, target year) with features that use ONLY observations from earlier years."""
    rows: list[dict] = []
    for key, obs in series_map(panel).items():
        hs, country = key.split("|")
        years = sorted(obs)
        for idx, year in enumerate(years):
            if idx < 2:
                continue
            # require consecutive annual lags
            if years[idx - 1] != year - 1 or years[idx - 2] != year - 2:
                continue
            v = [math.log(obs[years[idx - k]]) for k in range(1, 5) if idx - k >= 0 and years[idx - k] == year - k]
            lag1, lag2 = v[0], v[1]
            lag3 = v[2] if len(v) >= 3 else np.nan
            lag4 = v[3] if len(v) >= 4 else np.nan
            growth1 = lag1 - lag2
            growth2 = lag2 - lag3 if not math.isnan(lag3) else np.nan
            growth3 = lag3 - lag4 if not (math.isnan(lag3) or math.isnan(lag4)) else np.nan
            growth_vals = [g for g in (growth1, growth2, growth3) if not math.isnan(g)]
            growth_mean2 = float(np.mean(growth_vals[:2])) if growth_vals else np.nan
            growth_mean3 = float(np.mean(growth_vals))
            lags3 = [x for x in (lag1, lag2, lag3) if not math.isnan(x)]
            roll_mean3 = float(np.mean(lags3))
            roll_std3 = float(np.std(lags3))
            rows.append(
                {
                    "series": key, "product_hs": hs, "country_code": country, "year": year, "value": obs[year],
                    "log_value": math.log(obs[year]),
                    "lag1": lag1, "lag2": lag2, "lag3": lag3,
                    "growth1": growth1, "growth2": growth2, "growth3": growth3,
                    "growth_mean2": growth_mean2, "growth_mean3": growth_mean3,
                    "roll_mean3": roll_mean3, "roll_std3": roll_std3,
                    "level": lag1, "dev_from_mean": lag1 - roll_mean3,
                    "target": math.log(obs[year]) - lag1,
                }
            )
    feat = pd.DataFrame(rows)
    if feat.empty:
        return feat
    # Cross-sectional average momentum by product and by market for the same origin year (uses only lags <= t-1).
    pg = feat.dropna(subset=["growth1"]).groupby(["product_hs", "year"])["growth1"].mean()
    cg = feat.dropna(subset=["growth1"]).groupby(["country_code", "year"])["growth1"].mean()
    feat["product_growth"] = [pg.get((h, y), np.nan) for h, y in zip(feat["product_hs"], feat["year"])]
    feat["country_growth"] = [cg.get((c, y), np.nan) for c, y in zip(feat["country_code"], feat["year"])]
    return feat.sort_values(["product_hs", "country_code", "year"]).reset_index(drop=True)


def _fit_xgb(train_rows: pd.DataFrame) -> xgb.XGBRegressor:
    model = xgb.XGBRegressor(**XGB_PARAMS)
    model.fit(train_rows[FEATURE_COLUMNS], train_rows["target"])
    return model


def _xgb_predict_value(model: xgb.XGBRegressor, row: dict) -> float:
    x = pd.DataFrame([{c: row.get(c, np.nan) for c in FEATURE_COLUMNS}])
    pred_growth = float(model.predict(x)[0]) * XGB_GROWTH_SHRINKAGE
    # Bound the implied one-year growth to a conservative +/- 60% to avoid pathological tree outputs.
    pred_growth = float(min(max(pred_growth, -0.916), 0.470))
    return float(math.exp(float(row["lag1"]) + pred_growth))


def _baseline_predictions(key: str, target_year: int, series: dict[str, dict[int, float]]) -> dict[str, float]:
    obs = series[key]
    hist_years = sorted(y for y in obs if y < target_year)
    if not hist_years:
        return {}
    hist = [obs[y] for y in hist_years]
    out: dict[str, float] = {}
    out["naive"] = hist[-1]
    out["seasonal_naive"] = hist[-2] if len(hist) >= 2 else hist[-1]
    window = hist[-3:]
    out["moving_average"] = float(np.mean(window))
    if len(hist) >= 3:
        logs = np.log(np.array(hist, dtype=float))
        slope, intercept = np.polyfit(np.array(hist_years, dtype=float), logs, 1)
        out["linear_trend"] = float(math.exp(intercept + slope * target_year))
    else:
        out["linear_trend"] = hist[-1]
    # Guard against pathological extrapolation from short histories.
    for name in ("linear_trend",):
        cap = max(hist) * 5.0
        floor = max(min(hist) * 0.2, 1.0)
        out[name] = float(min(max(out[name], floor), cap))
    return out


def train_and_evaluate(processed_dir: Path | None = None, artifacts_dir: Path | None = None, make_charts: bool = True) -> dict:
    processed_dir = processed_dir or PROCESSED_DIR
    artifacts_dir = artifacts_dir or ML_ARTIFACTS_DIR
    artifacts_dir.mkdir(parents=True, exist_ok=True)
    (artifacts_dir / "charts").mkdir(parents=True, exist_ok=True)

    panel = load_panel(processed_dir / "trade_statistics.csv")
    series = series_map(panel)
    feat = build_feature_frame(panel)
    now = datetime.now(timezone.utc)

    train_rows = feat[feat["year"] <= TRAIN_END].copy()
    test_train_rows = feat[feat["year"] <= max(VAL_YEARS)].copy()
    full_rows = feat.copy()

    xgb_val = _fit_xgb(train_rows)
    xgb_test = _fit_xgb(test_train_rows)
    xgb_full = _fit_xgb(full_rows)

    # Predictions for every held-out (series, year): 2022-2023 with the <=2021 model, 2024-2025 with the <=2023 model.
    predictions: dict[str, dict[str, dict[str, float]]] = {}
    eval_rows: list[dict] = []
    feat_index = {(r.series, int(r.year)): r for r in feat.itertuples(index=False)}
    for key, obs in series.items():
        for year in VAL_YEARS + TEST_YEARS:
            if year not in obs:
                continue
            row = feat_index.get((key, year))
            preds = _baseline_predictions(key, year, series)
            if row is not None:
                row_dict = row._asdict()
                model = xgb_val if year in VAL_YEARS else xgb_test
                preds["xgboost"] = _xgb_predict_value(model, row_dict)
            if not preds:
                continue
            predictions.setdefault(key, {})[str(year)] = {m: float(v) for m, v in preds.items()}
            for m, v in preds.items():
                split = "validation" if year in VAL_YEARS else "test"
                eval_rows.append({"series": key, "year": year, "split": split, "model": m, "actual": obs[year], "predicted": v})

    ev = pd.DataFrame(eval_rows)
    metrics: dict[str, dict[str, dict]] = {}
    residuals: dict[str, dict] = {}
    for m in MODEL_KEYS:
        metrics[m] = {}
        for split in ("validation", "test"):
            sub = ev[(ev["model"] == m) & (ev["split"] == split)]
            mt = compute_metrics(sub["actual"].to_numpy(), sub["predicted"].to_numpy()) if len(sub) else Metrics(0, 0, 0, 0)
            metrics[m][split] = mt.as_dict()
        sub_v = ev[(ev["model"] == m) & (ev["split"] == "validation")]
        if len(sub_v):
            resid = np.log(sub_v["actual"].to_numpy()) - np.log(sub_v["predicted"].to_numpy())
            residuals[m] = {
                "q10": float(np.quantile(resid, 0.10)),
                "q90": float(np.quantile(resid, 0.90)),
                "std": float(np.std(resid)),
                "n": int(len(resid)),
            }
        else:
            residuals[m] = {"q10": -0.15, "q90": 0.15, "std": 0.1, "n": 0}

    ranking = sorted(MODEL_KEYS, key=lambda m: metrics[m]["validation"]["wape_pct"])
    selected_model = ranking[0]
    models_out = []
    for m in MODEL_KEYS:
        models_out.append(
            {
                "model": m,
                "label": MODEL_LABELS[m],
                "validation": metrics[m]["validation"],
                "test": metrics[m]["test"],
                "rank": ranking.index(m) + 1,
                "selected": m == selected_model,
            }
        )

    importance = np.asarray(xgb_full.feature_importances_, dtype=float)
    if importance.sum() > 0:
        importance = importance / importance.sum()
    feature_importance = sorted(
        [{"feature": f, "importance": round(float(w), 4)} for f, w in zip(FEATURE_COLUMNS, importance)],
        key=lambda d: -d["importance"],
    )

    # Latest cross-sectional growth by product and market (used by recursive runtime forecasts for h > 1).
    last_year = int(feat["year"].max())
    pg = feat.dropna(subset=["growth1"]).groupby(["product_hs", "year"])["growth1"].mean()
    cg = feat.dropna(subset=["growth1"]).groupby(["country_code", "year"])["growth1"].mean()
    product_growth_latest = {h: float(pg.get((h, last_year), np.nan)) for h in sorted(feat["product_hs"].unique())}
    country_growth_latest = {c: float(cg.get((c, last_year), np.nan)) for c in sorted(feat["country_code"].unique())}

    artifacts_bundle = {
        "xgboost": {"val": xgb_val, "test": xgb_test, "full": xgb_full},
        "predictions": predictions,
        "residuals": residuals,
        "product_growth_latest": product_growth_latest,
        "country_growth_latest": country_growth_latest,
        "feature_columns": FEATURE_COLUMNS,
        "trained_at": now.isoformat(),
        "selected_model": selected_model,
        "train_end": TRAIN_END,
        "validation_years": list(VAL_YEARS),
        "test_years": list(TEST_YEARS),
        "xgboost_growth_shrinkage": XGB_GROWTH_SHRINKAGE,
    }
    bundle_path = artifacts_dir / "forecast_artifacts.joblib"
    joblib.dump(artifacts_bundle, bundle_path, compress=3)

    def _artifact(name: str, algorithm: str, rows: int, path: str) -> dict:
        return {"name": name, "algorithm": algorithm, "trained_at": now.isoformat(), "rows": int(rows), "path": path}

    report = {
        "generated_at": now.isoformat(),
        "dataset": {
            "observations": int(len(panel)),
            "series": int(panel.groupby(["product_hs", "country_code"]).ngroups),
            "year_min": int(panel["year"].min()),
            "year_max": int(panel["year"].max()),
            "train_years": f"{int(panel['year'].min())}-{TRAIN_END}",
            "validation_years": f"{VAL_YEARS[0]}-{VAL_YEARS[1]}",
            "test_years": f"{TEST_YEARS[0]}-{TEST_YEARS[1]}",
        },
        "target": "Annual import value (USD) per HS4 product and market — a trade-based demand proxy, one-step-ahead, evaluated on the original USD scale.",
        "selected_model": selected_model,
        "models": models_out,
        "xgboost_params": XGB_PARAMS,
        "xgboost_growth_shrinkage": XGB_GROWTH_SHRINKAGE,
        "feature_columns": FEATURE_COLUMNS,
        "feature_importance": feature_importance,
        "residuals": residuals,
        "artifacts": [
            _artifact("xgboost_validation", "XGBRegressor (trained <= 2021)", len(train_rows), "ml/artifacts/forecast_artifacts.joblib#xgboost.val"),
            _artifact("xgboost_test", "XGBRegressor (trained <= 2023)", len(test_train_rows), "ml/artifacts/forecast_artifacts.joblib#xgboost.test"),
            _artifact("xgboost_full", "XGBRegressor (trained <= 2025, production)", len(full_rows), "ml/artifacts/forecast_artifacts.joblib#xgboost.full"),
        ],
        "notes": [
            "Chronological one-step-ahead evaluation: for target year t only observations up to t-1 are used as features; the 2022-2023 rows are predicted by the model trained on years <= 2021 and the 2024-2025 rows by the model trained on years <= 2023.",
            "Model selection uses validation WAPE only; test metrics are reported once and were not used for tuning. XGBoost hyperparameters and its log-growth shrinkage factor (0.4) were chosen on validation WAPE via a small grid search.",
            "XGBoost predicts the log-growth over the previous year from pooled lag, momentum and rolling features; the implied one-year growth is bounded to [-60%, +60%] to avoid pathological tree outputs.",
            "UN Comtrade annual imports are a demand proxy, not direct consumer sales.",
            "Uncertainty intervals use empirical 10th/90th percentiles of validation log-residuals, widened by sqrt(horizon) for multi-step forecasts (approximate).",
            "Validation/test rows exclude series with missing observations for the evaluated year (e.g. markets that have not reported 2024-2025 yet).",
        ],
    }
    (artifacts_dir / "evaluation_report.json").write_text(json.dumps(report, indent=2, ensure_ascii=False), encoding="utf-8")

    if make_charts:
        try:
            _make_charts(ev, report, artifacts_dir / "charts", series, predictions)
        except Exception as exc:  # pragma: no cover - chart rendering is non-critical
            print(f"WARNING: chart generation failed: {exc!r}")
    return report


def _make_charts(
    ev: pd.DataFrame,
    report: dict,
    out_dir: Path,
    series: dict[str, dict[int, float]],
    predictions: dict[str, dict[str, dict[str, float]]],
) -> None:
    import matplotlib

    matplotlib.use("Agg")
    import matplotlib.pyplot as plt

    plt.rcParams.update({"figure.dpi": 120, "font.size": 10, "axes.spines.top": False, "axes.spines.right": False})

    # 1) Model comparison (validation + test WAPE)
    models = report["models"]
    labels = [m["label"] for m in models]
    val_wape = [m["validation"]["wape_pct"] for m in models]
    test_wape = [m["test"]["wape_pct"] for m in models]
    fig, ax = plt.subplots(figsize=(8, 4))
    x = np.arange(len(models))
    ax.bar(x - 0.2, val_wape, width=0.4, label="Validation (2022-2023)", color="#1d4ed8")
    ax.bar(x + 0.2, test_wape, width=0.4, label="Test (2024-2025)", color="#0d9488")
    ax.set_xticks(x)
    ax.set_xticklabels(labels, rotation=18, ha="right")
    ax.set_ylabel("WAPE (%) — lower is better")
    ax.set_title("Forecast model comparison (held-out WAPE)")
    ax.legend(frameon=False)
    fig.tight_layout()
    fig.savefig(out_dir / "model_comparison.png")
    plt.close(fig)

    # 2) Actual vs predicted for the selected model (aggregate of top series) — scatter on log scale
    sel = report["selected_model"]
    sub = ev[ev["model"] == sel]
    fig, ax = plt.subplots(figsize=(5.5, 5.5))
    for split, color, marker in (("validation", "#1d4ed8", "o"), ("test", "#0d9488", "^")):
        s = sub[sub["split"] == split]
        ax.scatter(s["actual"], s["predicted"], s=14, alpha=0.5, color=color, marker=marker, label=f"{split} (n={len(s)})")
    lo = max(sub["actual"].min(), sub["predicted"].min()) * 0.8
    hi = max(sub["actual"].max(), sub["predicted"].max()) * 1.2
    ax.plot([lo, hi], [lo, hi], color="#64748b", linestyle="--", linewidth=1, label="Perfect forecast")
    ax.set_xscale("log")
    ax.set_yscale("log")
    ax.set_xlabel("Actual imports (USD, log scale)")
    ax.set_ylabel("Predicted imports (USD, log scale)")
    ax.set_title(f"Actual vs predicted — {report['models'][[m['model'] for m in models].index(sel)]['label']}")
    ax.legend(frameon=False, fontsize=8)
    fig.tight_layout()
    fig.savefig(out_dir / "actual_vs_predicted.png")
    plt.close(fig)

    # 3) Feature importance
    fi = report["feature_importance"]
    fig, ax = plt.subplots(figsize=(7, 3.6))
    ax.barh([d["feature"] for d in fi][::-1], [d["importance"] for d in fi][::-1], color="#1d4ed8")
    ax.set_xlabel("Normalized gain importance")
    ax.set_title("XGBoost feature importance")
    fig.tight_layout()
    fig.savefig(out_dir / "feature_importance.png")
    plt.close(fig)

    # 4) Example series: telephones (HS 8517) in its largest market in 2024-2025, actual history + one-step-ahead predictions
    hs = "8517"
    candidates = [(k, obs) for k, obs in series.items() if k.startswith(f"{hs}|") and 2025 in obs and 2024 in obs]
    if candidates:
        example_key, obs = max(candidates, key=lambda kv: kv[1].get(2024, 0.0))
        years = sorted(obs)
        preds = predictions.get(example_key, {})
        fig, ax = plt.subplots(figsize=(8, 4))
        ax.plot(years, [obs[y] / 1e9 for y in years], color="#1d4ed8", marker="o", linewidth=2, label="Actual imports")
        py = [int(y) for y in sorted(preds) if sel in preds[y]]
        ax.plot(py, [preds[str(y)][sel] / 1e9 for y in py], color="#d97706", marker="s", linestyle="--", linewidth=2, label=f"Predicted ({report['models'][[m['model'] for m in models].index(sel)]['label']})")
        ax.set_xlabel("Year")
        ax.set_ylabel("Imports (billion USD)")
        ax.set_title(f"Example series — HS {hs} in {example_key.split('|')[1]}: actual vs one-step-ahead forecast")
        ax.legend(frameon=False, fontsize=8)
        ax.grid(alpha=0.25)
        fig.tight_layout()
        fig.savefig(out_dir / "example_series_forecast.png")
        plt.close(fig)


def main() -> int:
    report = train_and_evaluate()
    print(json.dumps({"selected_model": report["selected_model"], "models": report["models"]}, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
