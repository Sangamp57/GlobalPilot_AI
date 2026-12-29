"""Product discovery and catalog endpoints (public)."""

from __future__ import annotations

from fastapi import APIRouter, Query
from sqlalchemy import func, or_, select

from app.api.v1.common import get_product_or_404
from app.core.deps import DbSession
from app.models import Product, TradeStatistic
from app.services import scoring
from app.services.serializers import product_out

router = APIRouter(prefix="/products", tags=["products"])


@router.get("/opportunities")
def product_opportunities(
    db: DbSession,
    category: str | None = None,
    limit: int = Query(default=10, ge=1, le=50),
    w_size: float = Query(default=0.30, ge=0, le=10),
    w_growth: float = Query(default=0.30, ge=0, le=10),
    w_momentum: float = Query(default=0.20, ge=0, le=10),
    w_market: float = Query(default=0.20, ge=0, le=10),
):
    weights = {"size": w_size, "growth": w_growth, "momentum": w_momentum, "market": w_market}
    return scoring.product_opportunities(db, category=category, limit=limit, weights=weights)


@router.get("/categories")
def categories(db: DbSession):
    rows = db.execute(select(Product.category, func.count(Product.id)).group_by(Product.category).order_by(Product.category)).all()
    return {"items": [{"category": c, "count": int(n)} for c, n in rows]}


@router.get("")
def list_products(
    db: DbSession,
    q: str | None = None,
    category: str | None = None,
    hs_code: str | None = None,
    limit: int = Query(default=100, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
):
    if q and q.strip():
        ql = q.strip().lower()
        rows = []
        for p in db.scalars(select(Product).order_by(Product.hs_code)).all():
            if category and p.category.lower() != category.lower():
                continue
            if hs_code and not p.hs_code.startswith(hs_code.strip()):
                continue
            hay = " ".join([p.name_en, p.name_zh, p.hs_code, p.category, p.description_en, " ".join(p.keywords or [])]).lower()
            if ql in hay:
                rows.append(p)
        total = len(rows)
        rows = rows[offset : offset + limit]
        return {"items": [product_out(p) for p in rows], "total": total}

    stmt = select(Product)
    count_stmt = select(func.count(Product.id))
    if category:
        stmt = stmt.where(func.lower(Product.category) == category.lower())
        count_stmt = count_stmt.where(func.lower(Product.category) == category.lower())
    if hs_code:
        stmt = stmt.where(Product.hs_code.like(f"{hs_code.strip()}%"))
        count_stmt = count_stmt.where(Product.hs_code.like(f"{hs_code.strip()}%"))
    total = int(db.scalar(count_stmt) or 0)
    rows = db.scalars(stmt.order_by(Product.hs_code).offset(offset).limit(limit)).all()
    return {"items": [product_out(p) for p in rows], "total": total}


@router.get("/{product_id}")
def get_product(product_id: int, db: DbSession):
    return product_out(get_product_or_404(db, product_id))
