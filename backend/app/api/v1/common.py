"""Shared helpers for API routers."""

from __future__ import annotations

import csv
import io

from fastapi import HTTPException
from sqlalchemy.orm import Session

from app.models import Country, Product


def get_product_or_404(db: Session, product_id: int) -> Product:
    product = db.get(Product, product_id)
    if product is None:
        raise HTTPException(status_code=404, detail=f"Product {product_id} was not found.")
    return product


def get_country_or_404(db: Session, code: str) -> Country:
    country = db.get(Country, (code or "").strip().upper())
    if country is None:
        raise HTTPException(status_code=404, detail=f"Country '{code}' was not found (expected ISO3 code).")
    return country


def raise_http(exc: Exception) -> None:
    status = getattr(exc, "status_code", None)
    detail = getattr(exc, "detail", None)
    if isinstance(status, int) and isinstance(detail, str):
        raise HTTPException(status_code=status, detail=detail)
    raise exc


def parse_csv_text(text: str) -> list[dict[str, str]]:
    """Parse CSV text into a list of lowercase-keyed dicts; raises ValueError on malformed input."""
    if text.startswith("\ufeff"):
        text = text[1:]
    reader = csv.DictReader(io.StringIO(text))
    if not reader.fieldnames:
        raise ValueError("CSV file has no header row.")
    out = []
    for row in reader:
        clean = {(k or "").strip().lower(): (v or "").strip() for k, v in row.items() if k is not None}
        if any(clean.values()):
            out.append(clean)
    return out


def parse_float(value: str | None) -> float | None:
    if value is None or str(value).strip() == "":
        return None
    try:
        return float(str(value).replace(",", "").replace("$", "").strip())
    except ValueError:
        return None


def parse_int(value: str | None) -> int | None:
    f = parse_float(value)
    if f is None:
        return None
    try:
        return int(round(f))
    except (ValueError, OverflowError):
        return None
