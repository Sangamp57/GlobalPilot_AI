"""Administration endpoints: stats, data-source refresh, users, configuration and settings."""

from __future__ import annotations

import csv
import sys
import threading
from datetime import datetime, timezone
from typing import Any

from fastapi import APIRouter, BackgroundTasks, HTTPException
from sqlalchemy import func, select

from app.core.config import BACKEND_DIR, PROCESSED_DIR, settings
from app.core.deps import AdminUser, DbSession
from app.models import (
    AgentExecution,
    AiReport,
    AppSetting,
    Competitor,
    Country,
    CountryIndicator,
    DataSource,
    ForecastResult,
    FxRate,
    MlModel,
    Product,
    Supplier,
    TradeStatistic,
    User,
)
from app.schemas.api import SettingsPatch, UserPatch
from app.services.cache import cache
from app.services.llm import runtime_llm_config, set_setting
from app.services.serializers import data_source_out, now_iso, user_out, utc_iso

if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

router = APIRouter(prefix="/admin", tags=["admin"])


@router.get("/stats")
def stats(db: DbSession, admin: AdminUser):
    def count(model, *where):
        stmt = select(func.count()).select_from(model)
        for w in where:
            stmt = stmt.where(w)
        return int(db.scalar(stmt) or 0)

    return {
        "users": count(User),
        "active_users": count(User, User.is_active.is_(True)),
        "admins": count(User, User.role == "admin"),
        "products": count(Product),
        "countries": count(Country),
        "trade_observations": count(TradeStatistic),
        "country_indicators": count(CountryIndicator),
        "reports": count(AiReport),
        "agent_executions": count(AgentExecution),
        "suppliers": count(Supplier),
        "competitors": count(Competitor),
        "forecasts": count(ForecastResult),
        "data_sources": count(DataSource),
    }


@router.get("/data-sources")
def data_sources(db: DbSession, admin: AdminUser):
    rows = db.scalars(select(DataSource).order_by(DataSource.id)).all()
    return [data_source_out(d) for d in rows]


def _update_source(db, key: str, *, record_count: int | None = None, status: str, notes: str | None = None, refreshed: bool = False) -> DataSource:
    src = db.scalar(select(DataSource).where(DataSource.key == key))
    if src is None:
        raise HTTPException(status_code=404, detail=f"Data source '{key}' not found.")
    if record_count is not None:
        src.record_count = int(record_count)
    src.status = status
    if notes is not None:
        src.notes = notes[:2000]
    if refreshed:
        src.last_refreshed_at = datetime.now(timezone.utc)
    db.add(src)
    db.commit()
    db.refresh(src)
    return src


def _refresh_worldbank(db) -> int:
    from scripts.data import build_dataset, download_worldbank

    download_worldbank.download()
    _, meta = build_dataset.build_indicators()
    path = PROCESSED_DIR / "country_indicators.csv"
    existing = {(r.country_code, r.indicator_code, r.year): r for r in db.scalars(select(CountryIndicator)).all()}
    valid_countries = {c for c in db.scalars(select(Country.code)).all()}
    updated = 0
    with path.open(encoding="utf-8") as fh:
        for row in csv.DictReader(fh):
            if row["country_code"] not in valid_countries:
                continue
            key = (row["country_code"], row["indicator_code"], int(row["year"]))
            obj = existing.get(key)
            if obj is None:
                obj = CountryIndicator(
                    country_code=row["country_code"], indicator_code=row["indicator_code"], indicator_name=row["indicator_name"],
                    year=int(row["year"]), value=float(row["value"]), source=row["source"],
                    retrieved_at=datetime.fromisoformat(row["retrieved_at"]) if row.get("retrieved_at") else None,
                )
                db.add(obj)
                existing[key] = obj
            else:
                obj.value = float(row["value"])
                obj.indicator_name = row["indicator_name"]
                obj.source = row["source"]
            updated += 1
    db.commit()
    return updated


def _upsert_fx_rows(db, rows: list[dict]) -> int:
    existing = {r.quote_currency: r for r in db.scalars(select(FxRate).where(FxRate.base_currency == "USD")).all()}
    for row in rows:
        obj = existing.get(row["quote_currency"])
        if obj is None:
            obj = FxRate(base_currency="USD", quote_currency=row["quote_currency"], rate=float(row["rate"]), rate_date=row["rate_date"], source=row["source"])
            db.add(obj)
            existing[row["quote_currency"]] = obj
        else:
            obj.rate = float(row["rate"])
            obj.rate_date = row["rate_date"]
            obj.source = row["source"]
        obj.retrieved_at = datetime.now(timezone.utc)
    db.commit()
    return len(rows)


def _refresh_fx(db) -> int:
    from scripts.data import build_dataset, download_fx

    download_fx.download()
    rows, _meta = build_dataset.build_fx()
    return _upsert_fx_rows(db, rows)


def _refresh_comtrade(db) -> int:
    from scripts.data import build_dataset, download_comtrade

    # Download any missing batch-years (cached raw files are reused) and rebuild the processed panel.
    batches = ["A", "B"]
    for batch in batches:
        for year in build_dataset.YEARS:
            if not download_comtrade.is_valid_cache(download_comtrade.cache_path(batch, year)):
                res = download_comtrade.download_year(batch, year, force=False, sleep_s=3.0)
                if res.get("status") == "error":
                    raise RuntimeError(f"Comtrade download failed for batch {batch} {year}: {res.get('error')}")
    _, meta = build_dataset.build_trade()
    path = PROCESSED_DIR / "trade_statistics.csv"
    products = {p.hs_code: p.id for p in db.scalars(select(Product)).all()}
    countries = {c for c in db.scalars(select(Country.code)).all()}
    existing = {(r.product_id, r.country_code, r.year, r.flow): r for r in db.scalars(select(TradeStatistic)).all()}
    updated = 0
    with path.open(encoding="utf-8") as fh:
        for row in csv.DictReader(fh):
            pid = products.get(row["product_hs"])
            if pid is None or row["country_code"] not in countries:
                continue
            key = (pid, row["country_code"], int(row["year"]), row["flow"])
            value = float(row["trade_value_usd"])
            if key in existing:
                existing[key].trade_value_usd = value
            else:
                db.add(
                    TradeStatistic(
                        product_id=pid, country_code=row["country_code"], year=int(row["year"]), flow=row["flow"],
                        trade_value_usd=value, source=row.get("source") or "UN Comtrade (public preview API)",
                        retrieved_at=datetime.fromisoformat(row["retrieved_at"]) if row.get("retrieved_at") else None,
                    )
                )
            updated += 1
            if updated % 1000 == 0:
                db.flush()
    db.commit()
    return updated


def _comtrade_background(source_id: int) -> None:
    from app.db.session import SessionLocal

    db = SessionLocal()
    try:
        src = db.get(DataSource, source_id)
        if src is not None:
            src.status = "running"
            src.updated_at = datetime.now(timezone.utc)
            db.commit()
        rows = _refresh_comtrade(db)
        _update_source(db, "comtrade", record_count=rows, status="ready", notes="Refreshed via admin panel from the UN Comtrade public preview API (annual imports, HS4, partner = World).", refreshed=True)
    except Exception as exc:  # pragma: no cover - network dependent
        db.rollback()
        try:
            src = db.get(DataSource, source_id)
            if src is not None:
                src.status = "error"
                src.notes = f"Last refresh failed: {str(exc)[:500]}"
                db.commit()
        except Exception:
            pass
    finally:
        cache.clear()
        db.close()


@router.post("/data-sources/{key}/refresh")
def refresh_source(key: str, background_tasks: BackgroundTasks, db: DbSession, admin: AdminUser):
    key = key.lower()
    src = db.scalar(select(DataSource).where(DataSource.key == key))
    if src is None:
        raise HTTPException(status_code=404, detail=f"Data source '{key}' is not managed by the admin panel (valid keys: worldbank, fx, comtrade).")
    if key == "comtrade":
        if src.status == "running":
            return {"source": data_source_out(src), "message": "A Comtrade refresh is already running in the background.", "rows_updated": None}
        src.status = "running"
        src.updated_at = datetime.now(timezone.utc)
        db.commit()
        background_tasks.add_task(_comtrade_background, src.id)
        db.refresh(src)
        return {
            "source": data_source_out(src),
            "message": "Comtrade refresh started in the background. Poll GET /admin/data-sources until status is 'ready' or 'error'. Cached batch-years are reused; missing years are downloaded with polite throttling.",
            "rows_updated": None,
        }
    try:
        if key == "worldbank":
            rows = _refresh_worldbank(db)
            src = _update_source(db, key, record_count=rows, status="ready", notes="Refreshed via admin panel from the World Bank Indicators API v2 (40 markets, 13 indicators, 2015–2025).", refreshed=True)
        elif key == "fx":
            rows = _refresh_fx(db)
            src = _update_source(db, key, record_count=rows, status="ready", notes="Refreshed via admin panel from Frankfurter (ECB) with ExchangeRate-API open access fallback for uncovered currencies.", refreshed=True)
        else:  # pragma: no cover
            raise HTTPException(status_code=404, detail="Unknown data source key.")
    except HTTPException:
        raise
    except Exception as exc:
        db.rollback()
        try:
            _update_source(db, key, status="error", notes=f"Last refresh failed: {str(exc)[:500]}")
        except Exception:
            pass
        raise HTTPException(status_code=502, detail=f"Upstream data source '{key}' could not be refreshed: {str(exc)[:200]}") from exc
    cache.clear()
    return {"source": data_source_out(src), "message": f"Refreshed '{key}' successfully ({rows} rows processed).", "rows_updated": rows}


@router.get("/users")
def list_users(db: DbSession, admin: AdminUser):
    rows = db.scalars(select(User).order_by(User.created_at.desc(), User.id.desc())).all()
    return {"items": [user_out(u) for u in rows], "total": len(rows)}


@router.patch("/users/{user_id}")
def patch_user(user_id: int, payload: UserPatch, db: DbSession, admin: AdminUser):
    user = db.get(User, user_id)
    if user is None:
        raise HTTPException(status_code=404, detail="User not found.")
    if user.id == admin.id and (payload.is_active is False or payload.role == "user"):
        raise HTTPException(status_code=400, detail="You cannot deactivate or demote your own admin account.")
    if payload.is_active is not None:
        user.is_active = payload.is_active
    if payload.role is not None:
        user.role = payload.role
    user.updated_at = datetime.now(timezone.utc)
    db.add(user)
    db.commit()
    db.refresh(user)
    return user_out(user)


def _config(db) -> dict[str, Any]:
    llm = runtime_llm_config(db)
    artifacts = db.scalars(select(MlModel).order_by(MlModel.id)).all()
    report_path = BACKEND_DIR / "ml" / "artifacts" / "evaluation_report.json"
    return {
        "app_name": settings.app_name,
        "version": settings.app_version,
        "env": settings.app_env,
        "demo_mode": not llm["available"],
        "database_backend": "sqlite" if settings.is_sqlite else "postgresql",
        "llm": {
            "configured": llm["configured"],
            "enabled": llm["enabled"],
            "provider": llm["provider"],
            "model": llm["model"],
            "base_url_masked": llm["base_url_masked"],
            "temperature": llm["temperature"],
            "timeout_seconds": llm["timeout_seconds"],
        },
        "rate_limit_enabled": settings.rate_limit_enabled,
        "model_artifacts": [
            {
                "name": m.name, "algorithm": m.algorithm, "trained_at": utc_iso(m.trained_at), "rows": m.rows,
                "metrics": m.metrics, "path": m.artifact_path, "version": m.version, "is_active": m.is_active,
            }
            for m in artifacts
        ],
        "settings": [
            {"key": "llm_enabled", "value": llm["enabled"], "description": "Allow optional LLM calls for marketing copy and the research assistant when DEEPSEEK_API_KEY is configured in the environment.", "editable": True},
            {"key": "llm_model", "value": llm["model"], "description": "Model name sent to the configured OpenAI-compatible endpoint (empty = DEEPSEEK_MODEL from environment).", "editable": True},
            {"key": "llm_temperature", "value": llm["temperature"], "description": "Sampling temperature for optional LLM calls (0.0–1.5).", "editable": True},
            {"key": "report_artifacts_present", "value": report_path.exists(), "description": "Whether trained model evaluation artefacts are present on disk.", "editable": False},
        ],
        "notes": [
            "API keys are read from environment variables only and are never stored in the database or returned by the API.",
            "With no DEEPSEEK_API_KEY configured the platform runs in deterministic offline demo mode; enabling the LLM flag alone does not enable external calls.",
        ],
    }


@router.get("/config")
def get_config(db: DbSession, admin: AdminUser):
    return _config(db)


@router.patch("/settings")
def patch_settings(payload: SettingsPatch, db: DbSession, admin: AdminUser):
    if payload.llm_enabled is not None:
        set_setting(db, "llm_enabled", bool(payload.llm_enabled))
    if payload.llm_temperature is not None:
        set_setting(db, "llm_temperature", float(payload.llm_temperature))
    if payload.llm_model is not None:
        set_setting(db, "llm_model", payload.llm_model.strip())
    return _config(db)
