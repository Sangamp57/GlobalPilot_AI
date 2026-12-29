"""Demand forecasting endpoints (public)."""

from __future__ import annotations

from fastapi import APIRouter, HTTPException, Query
from fastapi.responses import Response
from sqlalchemy import select

from app.api.v1.common import get_country_or_404, get_product_or_404
from app.core.deps import DbSession
from app.ml.train import MODEL_KEYS, MODEL_LABELS
from app.models import Country, Product, TradeStatistic
from app.schemas.api import ForecastRequest
from app.services import forecasting

router = APIRouter(prefix="/forecast", tags=["forecast"])

MODEL_DESCRIPTIONS = {
    "best": "Automatically uses the model with the lowest validation WAPE from the training evaluation.",
    "naive": "Forecast equals the latest observed value.",
    "seasonal_naive": "Forecast equals the value two years earlier (2-year seasonal lag).",
    "moving_average": "Forecast equals the mean of the last three observations.",
    "linear_trend": "Extrapolates a log-linear trend fitted to the series (bounded).",
    "xgboost": "Pooled XGBoost regressor on lag, momentum and rolling features with log-growth shrinkage.",
}


@router.get("/options")
def options(db: DbSession):
    products = db.scalars(select(Product).order_by(Product.hs_code)).all()
    countries = db.scalars(select(Country).order_by(Country.name_en)).all()
    codes_with_data = {code for code in db.scalars(select(TradeStatistic.country_code).distinct()).all()}
    return {
        "products": [{"id": p.id, "hs_code": p.hs_code, "name_en": p.name_en, "name_zh": p.name_zh} for p in products],
        "markets": [
            {"code": c.code, "name_en": c.name_en, "name_zh": c.name_zh, "has_data": c.code in codes_with_data} for c in countries
        ],
        "models": [{"key": "best", "label": "Best (auto-selected)", "description": MODEL_DESCRIPTIONS["best"]}]
        + [{"key": k, "label": MODEL_LABELS[k], "description": MODEL_DESCRIPTIONS[k]} for k in MODEL_KEYS],
        "default_model": "best",
    }


@router.get("/model-performance")
def model_performance():
    try:
        return forecasting.get_evaluation_report()
    except forecasting.ForecastError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.detail) from exc


@router.get("/export")
def export_forecast(
    db: DbSession,
    product_id: int = Query(...),
    country_code: str = Query(..., min_length=3, max_length=3),
    model: str = Query(default="best"),
    horizon: int = Query(default=3, ge=1, le=5),
):
    product = get_product_or_404(db, product_id)
    country = get_country_or_404(db, country_code)
    try:
        result = forecasting.forecast_series(db, product, country, model, horizon, persist=True)
    except forecasting.ForecastError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.detail) from exc
    csv_text = forecasting.forecast_csv(result)
    filename = f"globalpilot_forecast_{product.hs_code}_{country.code}.csv"
    return Response(
        content=csv_text,
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


@router.post("")
def forecast(payload: ForecastRequest, db: DbSession):
    product = get_product_or_404(db, payload.product_id)
    country = get_country_or_404(db, payload.country_code)
    try:
        return forecasting.forecast_series(db, product, country, payload.model, payload.horizon, persist=True)
    except forecasting.ForecastError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.detail) from exc
