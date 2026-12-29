"""Runtime demand-forecasting service backed by trained artefacts (no leakage, offline capable)."""

from __future__ import annotations

import json
import math
import threading
from pathlib import Path
from typing import Any

import numpy as np
import pandas as pd
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.config import ML_ARTIFACTS_DIR
from app.ml.train import FEATURE_COLUMNS, MODEL_KEYS, MODEL_LABELS
from app.models import Country, ForecastResult, Product, TradeStatistic
from app.services.cache import cache, hash_key
from app.services.serializers import now_iso, utc_iso

_artifact_lock = threading.Lock()
_artifact_cache: dict[str, Any] = {"mtime": None, "bundle": None, "report": None}

COMMODITY_SOURCE = {
    "name": "UN Comtrade — International Trade Statistics (public preview API)",
    "url": "https://comtradeapi.un.org/public/v1/preview",
    "license": "UN Comtrade terms of use (free public preview access; attribution required)",
    "detail": "Annual imports by reporter country and HS4 product (partner = World, flow = imports).",
}


class ForecastError(Exception):
    def __init__(self, status_code: int, detail: str):
        super().__init__(detail)
        self.status_code = status_code
        self.detail = detail


def _load_artifacts() -> tuple[dict, dict]:
    bundle_path = ML_ARTIFACTS_DIR / "forecast_artifacts.joblib"
    report_path = ML_ARTIFACTS_DIR / "evaluation_report.json"
    if not bundle_path.exists() or not report_path.exists():
        raise ForecastError(503, "Forecast model artefacts are not available. Run backend/scripts/train_forecast.py first.")
    mtime = bundle_path.stat().st_mtime
    with _artifact_lock:
        if _artifact_cache["mtime"] != mtime or _artifact_cache["bundle"] is None:
            import joblib

            _artifact_cache["bundle"] = joblib.load(bundle_path)
            _artifact_cache["report"] = json.loads(report_path.read_text(encoding="utf-8"))
            _artifact_cache["mtime"] = mtime
    return _artifact_cache["bundle"], _artifact_cache["report"]


def get_evaluation_report() -> dict:
    _, report = _load_artifacts()
    return report


def invalidate_cache() -> None:
    cache.clear()


def _series(db: Session, product_id: int, country_code: str) -> list[tuple[int, float]]:
    rows = db.execute(
        select(TradeStatistic.year, TradeStatistic.trade_value_usd)
        .where(
            TradeStatistic.product_id == product_id,
            TradeStatistic.country_code == country_code,
            TradeStatistic.flow == "M",
        )
        .order_by(TradeStatistic.year)
    ).all()
    return [(int(y), float(v)) for y, v in rows if v is not None and v > 0]


def _features_from_series(history_vals: list[float], hs: str, country: str, bundle: dict) -> dict[str, float]:
    lv = [math.log(v) for v in history_vals[-4:]]
    lag1 = lv[-1]
    lag2 = lv[-2]
    lag3 = lv[-3] if len(lv) >= 3 else float("nan")
    lag4 = lv[-4] if len(lv) >= 4 else float("nan")
    growth1 = lag1 - lag2
    growth2 = lag2 - lag3 if len(lv) >= 3 else float("nan")
    growth3 = lag3 - lag4 if len(lv) >= 4 else float("nan")
    growth_vals = [g for g in (growth1, growth2, growth3) if not math.isnan(g)]
    lags3 = [x for x in (lag1, lag2, lag3) if not math.isnan(x)]
    roll_mean3 = float(np.mean(lags3))
    roll_std3 = float(np.std(lags3))
    return {
        "lag1": lag1,
        "lag2": lag2,
        "lag3": lag3,
        "growth1": growth1,
        "growth2": growth2,
        "growth3": growth3,
        "growth_mean2": float(np.mean(growth_vals[:2])) if growth_vals else float("nan"),
        "growth_mean3": float(np.mean(growth_vals)),
        "roll_mean3": roll_mean3,
        "roll_std3": roll_std3,
        "level": lag1,
        "dev_from_mean": lag1 - roll_mean3,
        "product_growth": float(bundle["product_growth_latest"].get(hs, float("nan"))),
        "country_growth": float(bundle["country_growth_latest"].get(country, float("nan"))),
    }


def _forecast_values(model_key: str, history: list[tuple[int, float]], horizon: int, hs: str, country: str, bundle: dict) -> list[float]:
    years = [y for y, _ in history]
    vals = [v for _, v in history]
    out: list[float] = []
    if model_key == "naive":
        out = [vals[-1]] * horizon
    elif model_key == "seasonal_naive":
        ext = vals[:]
        for _ in range(horizon):
            pred = ext[-2] if len(ext) >= 2 else ext[-1]
            out.append(pred)
            ext.append(pred)
    elif model_key == "moving_average":
        ext = vals[:]
        for _ in range(horizon):
            pred = float(np.mean(ext[-3:]))
            out.append(pred)
            ext.append(pred)
    elif model_key == "linear_trend":
        logs = np.log(np.array(vals, dtype=float))
        slope, intercept = np.polyfit(np.array(years, dtype=float), logs, 1)
        cap_hi = max(vals) * 5.0
        cap_lo = max(min(vals) * 0.2, 1.0)
        for h in range(1, horizon + 1):
            pred = float(math.exp(intercept + slope * (years[-1] + h)))
            out.append(float(min(max(pred, cap_lo), cap_hi)))
    elif model_key == "xgboost":
        model = bundle["xgboost"]["full"]
        shrinkage = float(bundle.get("xgboost_growth_shrinkage", 0.4))
        ext = vals[:]
        for _ in range(horizon):
            feats = _features_from_series(ext, hs, country, bundle)
            x = pd.DataFrame([{c: feats.get(c, float("nan")) for c in FEATURE_COLUMNS}])
            pred_growth = float(model.predict(x)[0]) * shrinkage
            pred_growth = float(min(max(pred_growth, -0.916), 0.470))
            pred = float(math.exp(math.log(ext[-1]) + pred_growth))
            out.append(pred)
            ext.append(pred)
    else:
        raise ForecastError(422, f"Unsupported model: {model_key}")
    return [max(float(v), 0.0) for v in out]


def _metrics(actual: list[float], predicted: list[float]) -> dict[str, float]:
    a = np.asarray(actual, dtype=float)
    p = np.asarray(predicted, dtype=float)
    err = a - p
    denom = float(np.sum(np.abs(a)))
    return {
        "mae": round(float(np.mean(np.abs(err))), 2),
        "rmse": round(float(np.sqrt(np.mean(err**2))), 2),
        "wape_pct": round(float(np.sum(np.abs(err)) / denom * 100.0), 3) if denom > 0 else 0.0,
    }


def _data_version(db: Session, product_id: int, country_code: str) -> tuple:
    row = db.execute(
        select(func.count(TradeStatistic.id), func.sum(TradeStatistic.trade_value_usd), func.max(TradeStatistic.year)).where(
            TradeStatistic.product_id == product_id,
            TradeStatistic.country_code == country_code,
            TradeStatistic.flow == "M",
        )
    ).one()
    return (int(row[0] or 0), float(row[1] or 0.0), int(row[2] or 0))


def forecast_series(
    db: Session,
    product: Product,
    country: Country,
    model_requested: str = "best",
    horizon: int = 3,
    *,
    persist: bool = True,
) -> dict[str, Any]:
    if horizon < 1 or horizon > 5:
        raise ForecastError(422, "horizon must be between 1 and 5")
    if model_requested != "best" and model_requested not in MODEL_KEYS:
        raise ForecastError(422, f"Unknown model '{model_requested}'. Valid values: best, {', '.join(MODEL_KEYS)}")

    bundle, report = _load_artifacts()
    history = _series(db, product.id, country.code)
    if len(history) < 3:
        raise ForecastError(422, "At least 3 annual observations are required to forecast this product/market series.")

    selected_model = report["selected_model"]
    model_used = selected_model if model_requested == "best" else model_requested

    version = _data_version(db, product.id, country.code)
    cache_key = hash_key("forecast", product.id, country.code, model_used, horizon, version, bundle.get("trained_at"))
    cached = cache.get(cache_key)
    if cached is not None:
        response = dict(cached)
        response["cached"] = True
        return response

    last_year = history[-1][0]
    forecast_years = [last_year + h for h in range(1, horizon + 1)]
    values = _forecast_values(model_used, history, horizon, product.hs_code, country.code, bundle)

    residuals = bundle["residuals"].get(model_used, {"q10": -0.15, "q90": 0.15, "n": 0})
    supported = int(residuals.get("n", 0)) >= 4
    q10 = float(residuals["q10"]) if supported else -0.15
    q90 = float(residuals["q90"]) if supported else 0.15
    forecast_points = []
    for h, (yr, val) in enumerate(zip(forecast_years, values), start=1):
        logv = math.log(max(val, 1.0))
        lower = float(math.exp(logv + q10 * math.sqrt(h)))
        upper = float(math.exp(logv + q90 * math.sqrt(h)))
        forecast_points.append({"year": yr, "value": round(val, 2), "lower": round(max(lower, 0.0), 2), "upper": round(upper, 2)})

    key = f"{product.hs_code}|{country.code}"
    stored = (bundle.get("predictions") or {}).get(key, {})
    backtest: list[dict] = []
    comparison: list[dict] = []
    chosen_metrics: dict[str, Any] = {"mae": None, "rmse": None, "wape_pct": None}
    for m in MODEL_KEYS:
        pairs = []
        for yr_str in sorted(stored.keys()):
            pred = stored[yr_str].get(m)
            if pred is None:
                continue
            actual = next((v for y, v in history if y == int(yr_str)), None)
            if actual is None:
                continue
            pairs.append((int(yr_str), actual, float(pred)))
        if pairs:
            met = _metrics([p[1] for p in pairs], [p[2] for p in pairs])
        else:
            met = {"mae": None, "rmse": None, "wape_pct": None}
        comparison.append({"model": m, "label": MODEL_LABELS[m], **met})
        if m == model_used:
            chosen_metrics = met
            backtest = [{"year": yr, "actual": round(act, 2), "predicted": round(pred, 2)} for yr, act, pred in pairs]

    ranked = sorted([c for c in comparison if c["wape_pct"] is not None], key=lambda c: c["wape_pct"])
    rank_map = {c["model"]: i + 1 for i, c in enumerate(ranked)}
    for c in comparison:
        c["rank"] = rank_map.get(c["model"])
        c["is_selected"] = c["model"] == model_used

    latest_value = history[-1][1]
    final_value = values[-1]
    cagr = ((final_value / latest_value) ** (1.0 / horizon) - 1.0) * 100.0 if latest_value > 0 and final_value > 0 else 0.0
    direction = "growth" if cagr > 2 else "decline" if cagr < -2 else "broadly stable demand"
    interpretation = (
        f"{country.name_en} imported US${latest_value / 1e9:,.2f}B of HS {product.hs_code} ({product.name_en}) in {last_year}. "
        f"The {MODEL_LABELS[model_used]} model projects US${final_value / 1e9:,.2f}B by {forecast_years[-1]} "
        f"({cagr:+.1f}% implied annual change over {horizon} year{'s' if horizon > 1 else ''}), indicating {direction}. "
        f"The 90% interval for {forecast_years[-1]} is US${forecast_points[-1]['lower'] / 1e9:,.2f}B – US${forecast_points[-1]['upper'] / 1e9:,.2f}B."
    )

    limitations = [
        "International import statistics are a trade-based demand proxy, not direct measurements of consumer sales.",
        "The series is annual (UN Comtrade public preview API); within-year seasonality cannot be estimated.",
        f"The series has {len(history)} annual observations ({history[0][0]}–{last_year}); longer horizons carry wider uncertainty.",
        "Forecasts beyond the first horizon are recursive: each predicted year feeds the lag features of the next.",
        (
            "The 90% interval is derived from empirical 10th/90th percentiles of validation log-residuals of the global model, widened by sqrt(horizon); it is an approximate, not a guaranteed, range."
            if supported
            else "Too few backtest residuals were available for this model; the interval uses a wider heuristic (±15% per sqrt(horizon)) and should be treated as indicative only."
        ),
    ]
    if model_used == "xgboost":
        limitations.append("XGBoost is trained on a pooled panel across products and markets; its predicted log-growth is shrunk toward the naive forecast (shrinkage 0.4) to reduce variance.")
    if model_used == "seasonal_naive":
        limitations.append("With annual data the seasonal naive uses a 2-year lag as its seasonal period.")
    if model_used == "linear_trend":
        limitations.append("The trend model extrapolates the historical log-linear trend and is capped at 5x the historical maximum and 0.2x the historical minimum.")
    if len(history) < 6:
        limitations.append("Short history: model-selection evidence for this specific series is limited; global evaluation metrics dominate.")

    response: dict[str, Any] = {
        "id": None,
        "product": {"id": product.id, "hs_code": product.hs_code, "name_en": product.name_en, "name_zh": product.name_zh},
        "country": {"code": country.code, "name_en": country.name_en, "name_zh": country.name_zh},
        "model_requested": model_requested,
        "model_used": model_used,
        "model_label": MODEL_LABELS[model_used],
        "frequency": "annual",
        "unit": "USD",
        "history": [{"year": y, "value": round(v, 2)} for y, v in history],
        "forecast": forecast_points,
        "metrics": chosen_metrics,
        "backtest": backtest,
        "model_comparison": comparison,
        "uncertainty": {
            "level": 90,
            "method": (
                "Empirical 10th/90th percentile residual quantiles (log scale) from the 2022-2023 validation backtest of the global model, widened by sqrt(horizon)."
                if supported
                else "Heuristic ±15% per sqrt(horizon) interval (insufficient residuals for empirical quantiles)."
            ),
            "supported": supported,
        },
        "feature_importance": report.get("feature_importance") if model_used == "xgboost" else None,
        "limitations": limitations,
        "interpretation": interpretation,
        "sources": [COMMODITY_SOURCE],
        "generated_at": now_iso(),
        "cached": False,
    }

    if persist:
        row = ForecastResult(
            product_id=product.id,
            country_code=country.code,
            model_used=model_used,
            horizon=horizon,
            result_json={k: v for k, v in response.items() if k != "id"},
            mae=chosen_metrics.get("mae"),
            rmse=chosen_metrics.get("rmse"),
            wape_pct=chosen_metrics.get("wape_pct"),
        )
        db.add(row)
        db.commit()
        db.refresh(row)
        response["id"] = row.id

    cache.set(cache_key, response, ttl_seconds=1800)
    return response


def forecast_csv(result: dict[str, Any]) -> str:
    lines = ["year,actual,forecast,lower,upper,is_forecast"]
    for pt in result["history"]:
        lines.append(f"{pt['year']},{pt['value']:.2f},,,,false")
    for pt in result["forecast"]:
        lines.append(f"{pt['year']},,{pt['value']:.2f},{pt['lower']:.2f},{pt['upper']:.2f},true")
    return "\n".join(lines) + "\n"
