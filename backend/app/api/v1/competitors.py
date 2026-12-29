"""Competitor dataset CRUD, CSV import/export and analysis (authenticated, owner-scoped)."""

from __future__ import annotations

import csv
import io
from datetime import datetime, timezone

from fastapi import APIRouter, File, HTTPException, Query, Response, UploadFile, status
from sqlalchemy import or_, select

from app.api.v1.common import get_product_or_404, parse_csv_text, parse_float, parse_int
from app.core.deps import CurrentUser, DbSession
from app.models import Competitor
from app.schemas.api import CompetitorAnalyzeRequest, CompetitorCreate, CompetitorUpdate
from app.services import fx
from app.services.competitor import analyze_competitors
from app.services.serializers import competitor_out, now_iso

router = APIRouter(prefix="/competitors", tags=["competitors"])

MAX_UPLOAD_BYTES = 2 * 1024 * 1024
MAX_ROWS = 500


def _ensure_currency(db, currency: str) -> None:
    snap = fx.load_fx(db)
    if snap is None or currency.upper() not in snap.usd_rates:
        raise HTTPException(status_code=422, detail=f"Unsupported currency '{currency}'. Supported: {', '.join(sorted(snap.usd_rates)) if snap else 'none (FX data missing)'}.")


def _visible(db, product_id: int | None, user_id: int):
    stmt = select(Competitor).where(or_(Competitor.source_type == "demo_sample", Competitor.created_by == user_id))
    if product_id is not None:
        stmt = stmt.where(Competitor.product_id == product_id)
    return list(db.scalars(stmt.order_by(Competitor.product_id, Competitor.price)).all())


@router.get("")
def list_competitors(db: DbSession, user: CurrentUser, product_id: int | None = None):
    return [competitor_out(c) for c in _visible(db, product_id, user.id)]


@router.post("", status_code=status.HTTP_201_CREATED)
def create_competitor(payload: CompetitorCreate, db: DbSession, user: CurrentUser):
    get_product_or_404(db, payload.product_id)
    _ensure_currency(db, payload.currency)
    row = Competitor(
        product_id=payload.product_id, name=payload.name.strip(), marketplace=payload.marketplace.strip(),
        price=payload.price, currency=payload.currency, rating=payload.rating, reviews_count=payload.reviews_count,
        monthly_sales=payload.monthly_sales, revenue_estimate=payload.revenue_estimate, url=payload.url,
        notes=payload.notes, source_type="user_upload", created_by=user.id,
    )
    db.add(row)
    db.commit()
    db.refresh(row)
    return competitor_out(row)


def _owned_row(db, competitor_id: int, user):
    row = db.get(Competitor, competitor_id)
    if row is None or (row.created_by != user.id):
        if row is not None and row.source_type == "demo_sample" and row.product_id:
            raise HTTPException(status_code=403, detail="Demo sample records cannot be modified or deleted.")
        raise HTTPException(status_code=404, detail="Competitor record not found.")
    return row


@router.patch("/{competitor_id}")
def update_competitor(competitor_id: int, payload: CompetitorUpdate, db: DbSession, user: CurrentUser):
    row = _owned_row(db, competitor_id, user)
    data = payload.model_dump(exclude_unset=True)
    if "currency" in data and data["currency"]:
        _ensure_currency(db, data["currency"])
    for key, value in data.items():
        setattr(row, key, value)
    db.add(row)
    db.commit()
    db.refresh(row)
    return competitor_out(row)


@router.delete("/{competitor_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_competitor(competitor_id: int, db: DbSession, user: CurrentUser):
    row = _owned_row(db, competitor_id, user)
    db.delete(row)
    db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.post("/import")
async def import_competitors(
    db: DbSession, user: CurrentUser, file: UploadFile = File(...), product_id: int = Query(...)
):
    get_product_or_404(db, product_id)
    raw = await file.read(MAX_UPLOAD_BYTES + 1)
    if len(raw) > MAX_UPLOAD_BYTES:
        raise HTTPException(status_code=413, detail="CSV file is larger than 2 MB.")
    try:
        text = raw.decode("utf-8-sig")
    except UnicodeDecodeError:
        try:
            text = raw.decode("latin-1")
        except Exception as exc:
            raise HTTPException(status_code=400, detail="File must be UTF-8 or Latin-1 encoded CSV.") from exc
    try:
        rows = parse_csv_text(text)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    if len(rows) > MAX_ROWS:
        raise HTTPException(status_code=413, detail=f"CSV contains more than {MAX_ROWS} rows.")
    imported = 0
    errors: list[dict] = []
    snap = fx.load_fx(db)
    supported = set(snap.usd_rates.keys()) if snap else {"USD"}
    for i, r in enumerate(rows, start=2):
        name = (r.get("name") or "").strip()
        marketplace = (r.get("marketplace") or "").strip()
        price = parse_float(r.get("price"))
        currency = (r.get("currency") or "USD").strip().upper()
        if not name or len(name) > 160:
            errors.append({"row": i, "message": "name is required (max 160 characters)."})
            continue
        if not marketplace or len(marketplace) > 80:
            errors.append({"row": i, "message": "marketplace is required (max 80 characters)."})
            continue
        if price is None or price < 0:
            errors.append({"row": i, "message": "price must be a non-negative number."})
            continue
        if currency not in supported:
            errors.append({"row": i, "message": f"unsupported currency '{currency}'."})
            continue
        rating = parse_float(r.get("rating"))
        if rating is not None and not (0 <= rating <= 5):
            errors.append({"row": i, "message": "rating must be between 0 and 5."})
            continue
        reviews = parse_int(r.get("reviews_count"))
        sales = parse_int(r.get("monthly_sales"))
        revenue = parse_float(r.get("revenue_estimate"))
        if any(v is not None and v < 0 for v in (reviews, sales, revenue)):
            errors.append({"row": i, "message": "reviews_count, monthly_sales and revenue_estimate must be non-negative."})
            continue
        db.add(
            Competitor(
                product_id=product_id, name=name, marketplace=marketplace, price=price, currency=currency,
                rating=rating, reviews_count=reviews, monthly_sales=sales, revenue_estimate=revenue,
                url=(r.get("url") or None), notes=(r.get("notes") or None), source_type="user_upload", created_by=user.id,
            )
        )
        imported += 1
    db.commit()
    return {"imported": imported, "skipped": len(rows) - imported, "errors": errors[:100]}


@router.get("/export")
def export_competitors(db: DbSession, user: CurrentUser, product_id: int | None = None):
    rows = _visible(db, product_id, user.id)
    buf = io.StringIO()
    fields = ["id", "product_id", "name", "marketplace", "price", "currency", "rating", "reviews_count", "monthly_sales", "revenue_estimate", "url", "source_type", "notes"]
    writer = csv.DictWriter(buf, fieldnames=fields, extrasaction="ignore")
    writer.writeheader()
    for c in rows:
        writer.writerow(competitor_out(c))
    return Response(
        content=buf.getvalue(), media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": 'attachment; filename="globalpilot_competitors.csv"'},
    )


@router.post("/analyze")
def analyze(payload: CompetitorAnalyzeRequest, db: DbSession, user: CurrentUser):
    product = get_product_or_404(db, payload.product_id)
    _ensure_currency(db, payload.currency)
    records = [c for c in _visible(db, product.id, user.id) if payload.include_demo or c.source_type != "demo_sample"]
    return analyze_competitors(db, product, records, target_currency=payload.currency, target_price=payload.target_price)
