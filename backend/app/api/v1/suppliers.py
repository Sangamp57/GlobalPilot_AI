"""Supplier dataset CRUD, CSV import/export and weighted evaluation (authenticated, owner-scoped)."""

from __future__ import annotations

import csv
import io

from fastapi import APIRouter, File, HTTPException, Query, Response, UploadFile, status

from app.api.v1.common import get_country_or_404, get_product_or_404, parse_csv_text, parse_float, parse_int
from app.core.deps import CurrentUser, DbSession
from app.models import Country, Supplier
from app.schemas.api import SupplierCreate, SupplierEvaluateRequest, SupplierUpdate
from app.services import fx
from app.services.serializers import supplier_out
from app.agents.supplier_evaluation import visible_suppliers
from app.services.supplier import evaluate_suppliers

router = APIRouter(prefix="/suppliers", tags=["suppliers"])

MAX_UPLOAD_BYTES = 2 * 1024 * 1024
MAX_ROWS = 500


def _ensure_currency(db, currency: str) -> None:
    snap = fx.load_fx(db)
    if snap is None or currency.upper() not in snap.usd_rates:
        raise HTTPException(status_code=422, detail=f"Unsupported currency '{currency}'.")


def _ensure_country(db, code: str | None) -> None:
    if code and db.get(Country, code.upper()) is None:
        raise HTTPException(status_code=422, detail=f"Unknown country_code '{code}' (expected ISO3).")


@router.get("")
def list_suppliers(db: DbSession, user: CurrentUser, product_id: int | None = None):
    rows = visible_suppliers(db, product_id, user.id, True) if product_id is not None else [
        s for s in db.query(Supplier).filter(
            (Supplier.verification_status == "demo_sample") | (Supplier.created_by == user.id)
        ).order_by(Supplier.product_id, Supplier.price_per_unit).all()
    ]
    return [supplier_out(s) for s in rows]


@router.post("", status_code=status.HTTP_201_CREATED)
def create_supplier(payload: SupplierCreate, db: DbSession, user: CurrentUser):
    get_product_or_404(db, payload.product_id)
    _ensure_currency(db, payload.currency)
    _ensure_country(db, payload.country_code)
    row = Supplier(
        product_id=payload.product_id, name=payload.name.strip(), country_code=payload.country_code,
        contact=payload.contact, price_per_unit=payload.price_per_unit, currency=payload.currency, moq=payload.moq,
        lead_time_days=payload.lead_time_days, on_time_rate_pct=payload.on_time_rate_pct, defect_rate_pct=payload.defect_rate_pct,
        certifications=payload.certifications, verification_status=payload.verification_status,
        verified_source=payload.verified_source, notes=payload.notes, created_by=user.id,
    )
    db.add(row)
    db.commit()
    db.refresh(row)
    return supplier_out(row)


def _owned_row(db, supplier_id: int, user):
    row = db.get(Supplier, supplier_id)
    if row is None or row.created_by != user.id:
        if row is not None and row.verification_status == "demo_sample":
            raise HTTPException(status_code=403, detail="Demo sample records cannot be modified or deleted.")
        raise HTTPException(status_code=404, detail="Supplier record not found.")
    return row


@router.patch("/{supplier_id}")
def update_supplier(supplier_id: int, payload: SupplierUpdate, db: DbSession, user: CurrentUser):
    row = _owned_row(db, supplier_id, user)
    data = payload.model_dump(exclude_unset=True)
    if data.get("currency"):
        _ensure_currency(db, data["currency"])
    if "country_code" in data:
        _ensure_country(db, data["country_code"])
    for key, value in data.items():
        if key == "verification_status" and value is None:
            continue
        setattr(row, key, value)
    db.add(row)
    db.commit()
    db.refresh(row)
    return supplier_out(row)


@router.delete("/{supplier_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_supplier(supplier_id: int, db: DbSession, user: CurrentUser):
    row = _owned_row(db, supplier_id, user)
    db.delete(row)
    db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.post("/import")
async def import_suppliers(db: DbSession, user: CurrentUser, file: UploadFile = File(...), product_id: int = Query(...)):
    get_product_or_404(db, product_id)
    raw = await file.read(MAX_UPLOAD_BYTES + 1)
    if len(raw) > MAX_UPLOAD_BYTES:
        raise HTTPException(status_code=413, detail="CSV file is larger than 2 MB.")
    try:
        text = raw.decode("utf-8-sig")
    except UnicodeDecodeError:
        text = raw.decode("latin-1")
    try:
        rows = parse_csv_text(text)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    if len(rows) > MAX_ROWS:
        raise HTTPException(status_code=413, detail=f"CSV contains more than {MAX_ROWS} rows.")
    snap = fx.load_fx(db)
    supported = set(snap.usd_rates.keys()) if snap else {"USD"}
    country_codes = {c for c in db.query(Country.code).all() for c in c}
    imported = 0
    errors: list[dict] = []
    for i, r in enumerate(rows, start=2):
        name = (r.get("name") or "").strip()
        price = parse_float(r.get("price_per_unit"))
        currency = (r.get("currency") or "CNY").strip().upper()
        lead = parse_int(r.get("lead_time_days"))
        if not name or len(name) > 160:
            errors.append({"row": i, "message": "name is required (max 160 characters)."})
            continue
        if price is None or price <= 0:
            errors.append({"row": i, "message": "price_per_unit must be a positive number."})
            continue
        if currency not in supported:
            errors.append({"row": i, "message": f"unsupported currency '{currency}'."})
            continue
        if lead is None or lead < 0:
            errors.append({"row": i, "message": "lead_time_days must be a non-negative integer."})
            continue
        on_time = parse_float(r.get("on_time_rate_pct"))
        defect = parse_float(r.get("defect_rate_pct"))
        if (on_time is not None and not (0 <= on_time <= 100)) or (defect is not None and not (0 <= defect <= 100)):
            errors.append({"row": i, "message": "on_time_rate_pct and defect_rate_pct must be between 0 and 100."})
            continue
        cc = (r.get("country_code") or "").strip().upper() or None
        if cc and cc not in country_codes:
            errors.append({"row": i, "message": f"unknown country_code '{cc}'."})
            continue
        requested_status = (r.get("verification_status") or "").strip().lower()
        verified_source = (r.get("verified_source") or "").strip() or None
        status_val = "document_verified" if (requested_status == "document_verified" and verified_source) else "user_provided"
        db.add(
            Supplier(
                product_id=product_id, name=name, country_code=cc, contact=(r.get("contact") or None),
                price_per_unit=price, currency=currency, moq=parse_int(r.get("moq")), lead_time_days=lead,
                on_time_rate_pct=on_time, defect_rate_pct=defect, certifications=(r.get("certifications") or None),
                verification_status=status_val, verified_source=verified_source, notes=(r.get("notes") or None),
                created_by=user.id,
            )
        )
        imported += 1
    db.commit()
    return {"imported": imported, "skipped": len(rows) - imported, "errors": errors[:100]}


@router.get("/export")
def export_suppliers(db: DbSession, user: CurrentUser, product_id: int | None = None):
    rows = db.query(Supplier).filter(
        (Supplier.verification_status == "demo_sample") | (Supplier.created_by == user.id)
    )
    if product_id is not None:
        rows = rows.filter(Supplier.product_id == product_id)
    rows = rows.order_by(Supplier.product_id, Supplier.price_per_unit).all()
    buf = io.StringIO()
    fields = ["id", "product_id", "name", "country_code", "contact", "price_per_unit", "currency", "moq", "lead_time_days", "on_time_rate_pct", "defect_rate_pct", "certifications", "verification_status", "verified_source", "notes"]
    writer = csv.DictWriter(buf, fieldnames=fields, extrasaction="ignore")
    writer.writeheader()
    for s in rows:
        writer.writerow(supplier_out(s))
    return Response(
        content=buf.getvalue(), media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": 'attachment; filename="globalpilot_suppliers.csv"'},
    )


@router.post("/evaluate")
def evaluate(payload: SupplierEvaluateRequest, db: DbSession, user: CurrentUser):
    product = get_product_or_404(db, payload.product_id)
    records = visible_suppliers(db, product.id, user.id, payload.include_demo, payload.supplier_ids)
    return evaluate_suppliers(db, product, records, payload.weights)
