"""Seed the GlobalPilot AI database from processed datasets and create demo/bootstrap records.

Idempotent: safe to run repeatedly. Requires:
  backend/data/processed/*.csv (built by scripts/data/build_dataset.py)
  backend/ml/artifacts/evaluation_report.json (built by scripts/train_forecast.py)

Usage:
    python backend/scripts/seed.py
"""

from __future__ import annotations

import csv
import json
import sys
from datetime import datetime, timezone
from pathlib import Path

BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from sqlalchemy import delete, func, select  # noqa: E402

from app.core.config import ML_ARTIFACTS_DIR, PROCESSED_DIR, settings  # noqa: E402
from app.core.security import hash_password  # noqa: E402
from app.db.session import Base, SessionLocal, engine  # noqa: E402
from app.models import (  # noqa: E402
    AppSetting,
    Competitor,
    Country,
    CountryIndicator,
    DataSource,
    FxRate,
    MarketScore,
    MlModel,
    Product,
    Supplier,
    TradeStatistic,
    User,
)
from app.services import scoring  # noqa: E402
from scripts.data.catalog import SOURCES  # noqa: E402

D = PROCESSED_DIR


def _parse_dt(value: str | None) -> datetime | None:
    if not value:
        return None
    try:
        dt = datetime.fromisoformat(value.replace("Z", "+00:00"))
        return dt if dt.tzinfo else dt.replace(tzinfo=timezone.utc)
    except ValueError:
        return None


def _read_csv(name: str) -> list[dict]:
    path = D / name
    if not path.exists():
        raise FileNotFoundError(f"Processed dataset missing: {path}. Run scripts/data/build_dataset.py first.")
    with path.open(encoding="utf-8") as fh:
        return list(csv.DictReader(fh))


def seed_reference(db) -> dict:
    counts = {}

    # --- products ---
    existing_products = {p.hs_code: p for p in db.scalars(select(Product)).all()}
    n = 0
    for row in _read_csv("products.csv"):
        obj = existing_products.get(row["hs_code"])
        if obj is None:
            obj = Product(hs_code=row["hs_code"], name_en=row["name_en"], name_zh=row["name_zh"], category=row["category"])
            db.add(obj)
            existing_products[row["hs_code"]] = obj
        obj.name_en = row["name_en"]
        obj.name_zh = row["name_zh"]
        obj.category = row["category"]
        obj.description_en = row["description_en"]
        obj.description_zh = row["description_zh"]
        obj.unit = row["unit"] or "USD"
        obj.keywords = [k.strip() for k in row["keywords"].split("|") if k.strip()]
        n += 1
    db.commit()
    counts["products"] = n
    products = {p.hs_code: p.id for p in db.scalars(select(Product)).all()}

    # --- countries ---
    existing_countries = {c.code: c for c in db.scalars(select(Country)).all()}
    n = 0
    for row in _read_csv("countries.csv"):
        obj = existing_countries.get(row["code"])
        if obj is None:
            obj = Country(code=row["code"], iso2=row["iso2"], comtrade_code=int(row["comtrade_code"]), name_en=row["name_en"], name_zh=row["name_zh"], region=row["region"], income_level=row["income_level"], capital=row["capital"], latitude=float(row["latitude"]), longitude=float(row["longitude"]))
            db.add(obj)
        obj.iso2 = row["iso2"]
        obj.comtrade_code = int(row["comtrade_code"])
        obj.name_en = row["name_en"]
        obj.name_zh = row["name_zh"]
        obj.region = row["region"]
        obj.income_level = row["income_level"]
        obj.capital = row["capital"]
        obj.latitude = float(row["latitude"])
        obj.longitude = float(row["longitude"])
        n += 1
    db.commit()
    counts["countries"] = n
    country_codes = {c for c in db.scalars(select(Country.code)).all()}

    # --- trade statistics ---
    existing_trade = {(t.product_id, t.country_code, t.year, t.flow): t for t in db.scalars(select(TradeStatistic)).all()}
    n = 0
    latest_retrieved = None
    for row in _read_csv("trade_statistics.csv"):
        pid = products.get(row["product_hs"])
        if pid is None or row["country_code"] not in country_codes:
            continue
        key = (pid, row["country_code"], int(row["year"]), row["flow"])
        obj = existing_trade.get(key)
        retrieved = _parse_dt(row.get("retrieved_at"))
        latest_retrieved = max(latest_retrieved, retrieved) if (latest_retrieved and retrieved) else (latest_retrieved or retrieved)
        if obj is None:
            obj = TradeStatistic(product_id=pid, country_code=row["country_code"], year=int(row["year"]), flow=row["flow"], trade_value_usd=float(row["trade_value_usd"]), source=row.get("source") or "UN Comtrade (public preview API)")
            db.add(obj)
            existing_trade[key] = obj
        obj.trade_value_usd = float(row["trade_value_usd"])
        obj.net_weight_kg = float(row["net_weight_kg"]) if row.get("net_weight_kg") else None
        obj.quantity = float(row["quantity"]) if row.get("quantity") else None
        obj.quantity_unit = row.get("quantity_unit") or None
        obj.retrieved_at = retrieved
        n += 1
        if n % 1500 == 0:
            db.flush()
    db.commit()
    counts["trade_statistics"] = n

    # --- country indicators ---
    existing_ind = {(i.country_code, i.indicator_code, i.year): i for i in db.scalars(select(CountryIndicator)).all()}
    n = 0
    latest_ind = None
    for row in _read_csv("country_indicators.csv"):
        if row["country_code"] not in country_codes:
            continue
        key = (row["country_code"], row["indicator_code"], int(row["year"]))
        retrieved = _parse_dt(row.get("retrieved_at"))
        latest_ind = max(latest_ind, retrieved) if (latest_ind and retrieved) else (latest_ind or retrieved)
        obj = existing_ind.get(key)
        if obj is None:
            obj = CountryIndicator(country_code=row["country_code"], indicator_code=row["indicator_code"], indicator_name=row["indicator_name"], year=int(row["year"]), value=float(row["value"]), source=row.get("source") or "World Bank WDI (API v2)")
            db.add(obj)
            existing_ind[key] = obj
        obj.value = float(row["value"])
        obj.retrieved_at = retrieved
        n += 1
        if n % 1500 == 0:
            db.flush()
    db.commit()
    counts["country_indicators"] = n

    # --- FX ---
    existing_fx = {f.quote_currency: f for f in db.scalars(select(FxRate).where(FxRate.base_currency == "USD")).all()}
    n = 0
    latest_fx = None
    for row in _read_csv("fx_rates.csv"):
        retrieved = _parse_dt(row.get("retrieved_at"))
        latest_fx = max(latest_fx, retrieved) if (latest_fx and retrieved) else (latest_fx or retrieved)
        obj = existing_fx.get(row["quote_currency"])
        if obj is None:
            obj = FxRate(base_currency="USD", quote_currency=row["quote_currency"], rate=float(row["rate"]), rate_date=row["rate_date"], source=row["source"])
            db.add(obj)
            existing_fx[row["quote_currency"]] = obj
        obj.rate = float(row["rate"])
        obj.rate_date = row["rate_date"]
        obj.source = row["source"]
        obj.retrieved_at = retrieved
        n += 1
    db.commit()
    counts["fx_rates"] = n

    # --- data sources registry ---
    refreshed = {"comtrade": latest_retrieved or datetime.now(timezone.utc), "worldbank": latest_ind or datetime.now(timezone.utc), "fx": latest_fx or datetime.now(timezone.utc)}
    record_counts = {"comtrade": counts["trade_statistics"], "worldbank": counts["country_indicators"], "fx": counts["fx_rates"]}
    for src_def in SOURCES:
        obj = db.scalar(select(DataSource).where(DataSource.key == src_def["key"]))
        if obj is None:
            obj = DataSource(key=src_def["key"], name=src_def["name"], organization=src_def["organization"], url=src_def["url"], license=src_def["license"], description=src_def["description"], notes=src_def["notes"])
            db.add(obj)
        obj.name = src_def["name"]
        obj.organization = src_def["organization"]
        obj.url = src_def["url"]
        obj.license = src_def["license"]
        obj.description = src_def["description"]
        obj.record_count = record_counts[src_def["key"]]
        obj.status = "ready"
        obj.last_refreshed_at = refreshed[src_def["key"]]
        obj.updated_at = datetime.now(timezone.utc)
        if not obj.notes:
            obj.notes = src_def["notes"]
    db.commit()
    return counts


def seed_users(db) -> None:
    accounts = [
        (settings.admin_email.lower(), settings.admin_password, "Platform Administrator", "GlobalPilot AI", "admin"),
        (settings.demo_email.lower(), settings.demo_password, "Demo Seller", "Newton Demo Co.", "user"),
    ]
    for email, password, full_name, company, role in accounts:
        user = db.scalar(select(User).where(func.lower(User.email) == email))
        if user is None:
            db.add(User(email=email, password_hash=hash_password(password), full_name=full_name, company=company, role=role, locale="en", is_active=True))
    db.commit()


def seed_demo_datasets(db) -> dict:
    products = db.scalars(select(Product).order_by(Product.hs_code)).all()
    supplier_names = ["Demo Supplier Alpha (sample)", "Demo Supplier Beta (sample)", "Demo Supplier Gamma (sample)", "Demo Supplier Delta (sample)"]
    competitor_names = ["Demo Listing A (sample)", "Demo Listing B (sample)", "Demo Listing C (sample)", "Demo Listing D (sample)"]
    supplier_added = competitor_added = 0
    for idx, p in enumerate(products):
        # deterministic illustrative parameters (fictional demo sample data only)
        base_supplier = 18.0 + (idx % 7) * 6.5
        supplier_specs = [
            (base_supplier, "CNY", 25, 85.0, 2.5, 300),
            (base_supplier * 1.12, "CNY", 18, 92.0, 1.2, 500),
            (base_supplier * 0.93, "CNY", 32, 78.0, 4.0, 200),
            (base_supplier * 1.34, "USD", 14, 96.0, 0.8, 1000),
        ]
        has_suppliers = db.scalar(select(func.count(Supplier.id)).where(Supplier.product_id == p.id, Supplier.verification_status == "demo_sample")) or 0
        if has_suppliers == 0:
            for i, (price, cur, lead, on_time, defect, moq) in enumerate(supplier_specs):
                db.add(
                    Supplier(
                        product_id=p.id, name=supplier_names[i], country_code=["CHN", "VNM", "IND", "TUR"][i], contact=None,
                        price_per_unit=round(price, 2), currency=cur, moq=moq, lead_time_days=lead,
                        on_time_rate_pct=on_time, defect_rate_pct=defect, certifications="Demo sample — not a real certificate",
                        verification_status="demo_sample", verified_source=None,
                        notes="Fictional demo sample supplier created to demonstrate the supplier evaluation workflow. Not a real company.",
                        created_by=None,
                    )
                )
                supplier_added += 1
        base_price = 24.0 + (idx % 9) * 7.25
        competitor_specs = [
            (base_price * 0.86, 4.1, 420, 310),
            (base_price, 4.5, 1850, 720),
            (base_price * 1.18, 4.6, 640, 260),
            (base_price * 1.42, 4.3, 95, 80),
        ]
        has_competitors = db.scalar(select(func.count(Competitor.id)).where(Competitor.product_id == p.id, Competitor.source_type == "demo_sample")) or 0
        if has_competitors == 0:
            for i, (price, rating, reviews, sales) in enumerate(competitor_specs):
                db.add(
                    Competitor(
                        product_id=p.id, name=competitor_names[i], marketplace="Demo Marketplace", price=round(price, 2), currency="USD",
                        rating=rating, reviews_count=reviews, monthly_sales=sales, revenue_estimate=round(price * sales, 2), url=None,
                        source_type="demo_sample", notes="Fictional demo sample record created to demonstrate competitor analysis. Not a real listing, price or revenue.",
                        created_by=None,
                    )
                )
                competitor_added += 1
    db.commit()
    return {"demo_suppliers_added": supplier_added, "demo_competitors_added": competitor_added}


def seed_ml_models(db) -> int:
    report_path = ML_ARTIFACTS_DIR / "evaluation_report.json"
    if not report_path.exists():
        return 0
    report = json.loads(report_path.read_text(encoding="utf-8"))
    trained_at = _parse_dt(report.get("generated_at"))
    models = {m["model"]: m for m in report.get("models", [])}
    xgb_val = models.get("xgboost", {}).get("validation", {})
    xgb_test = models.get("xgboost", {}).get("test", {})
    rows_map = {a["name"]: a for a in report.get("artifacts", [])}
    specs = [
        ("xgboost_validation", "XGBRegressor", rows_map.get("xgboost_validation", {}).get("rows", 0), {"validation": xgb_val}, "ml/artifacts/forecast_artifacts.joblib#xgboost.val", "Trained on years <= 2021 for validation-period (2022-2023) backtests."),
        ("xgboost_test", "XGBRegressor", rows_map.get("xgboost_test", {}).get("rows", 0), {"test": xgb_test}, "ml/artifacts/forecast_artifacts.joblib#xgboost.test", "Trained on years <= 2023 for test-period (2024-2025) backtests."),
        ("xgboost_full", "XGBRegressor", rows_map.get("xgboost_full", {}).get("rows", 0), {"validation": xgb_val, "test": xgb_test}, "ml/artifacts/forecast_artifacts.joblib#xgboost.full", "Production model trained on all available years (<= 2025) used for recursive forecasts."),
    ]
    for name, algo, rows, metrics, path, notes in specs:
        obj = db.scalar(select(MlModel).where(MlModel.name == name))
        if obj is None:
            obj = MlModel(name=name, algorithm=algo, version="1.0.0", metrics=metrics, features=report.get("feature_columns", []), trained_at=trained_at, rows=int(rows or 0), artifact_path=path, is_active=True, notes=notes)
            db.add(obj)
        else:
            obj.metrics = metrics
            obj.features = report.get("feature_columns", [])
            obj.trained_at = trained_at
            obj.rows = int(rows or 0)
            obj.notes = notes
    db.commit()
    return len(specs)


def seed_market_scores(db) -> int:
    """Refresh baseline default-weight market scores snapshot in the `market_scores` table."""
    db.execute(delete(MarketScore))
    db.commit()
    products = db.scalars(select(Product).order_by(Product.hs_code)).all()
    total = 0
    now = datetime.now(timezone.utc)
    for p in products:
        res = scoring.score_markets(db, p)
        for r in res["results"]:
            db.add(
                MarketScore(
                    product_id=p.id, country_code=r["country_code"], weights=res["weights"], score=r["score"], rank=r["rank"],
                    components={k: {"raw": v["raw"], "normalized": v["normalized"], "weight": v["weight"], "contribution": v["contribution"]} for k, v in r["components"].items()},
                    computed_at=now, user_id=None,
                )
            )
            total += 1
        if total % 400 == 0:
            db.flush()
    db.commit()
    return total


def seed_settings(db) -> None:
    defaults = {"llm_enabled": True, "llm_temperature": 0.3, "llm_model": ""}
    for key, value in defaults.items():
        if db.get(AppSetting, key) is None:
            db.add(AppSetting(key=key, value={"value": value}))
    db.commit()


def main() -> int:
    D.mkdir(parents=True, exist_ok=True)
    Base.metadata.create_all(engine)
    db = SessionLocal()
    try:
        counts = seed_reference(db)
        seed_users(db)
        demo = seed_demo_datasets(db)
        ml = seed_ml_models(db)
        seed_settings(db)
        scores = seed_market_scores(db)
        print(json.dumps({"reference": counts, **demo, "ml_models": ml, "market_scores": scores, "users": 2}, indent=2))
    finally:
        db.close()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
