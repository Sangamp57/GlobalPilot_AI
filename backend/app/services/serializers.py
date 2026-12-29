"""Small serialization helpers shared by routers and services."""

from __future__ import annotations

from datetime import datetime, timezone
from typing import Any

from app.models import (
    AgentExecution,
    Competitor,
    Country,
    DataSource,
    Product,
    Project,
    Supplier,
    User,
)


def utc_iso(value: datetime | None) -> str | None:
    if value is None:
        return None
    if value.tzinfo is None:
        value = value.replace(tzinfo=timezone.utc)
    else:
        value = value.astimezone(timezone.utc)
    return value.replace(microsecond=0).isoformat().replace("+00:00", "Z")


def now_iso() -> str:
    return utc_iso(datetime.now(timezone.utc)) or ""


def user_out(user: User) -> dict[str, Any]:
    return {
        "id": user.id,
        "email": user.email,
        "full_name": user.full_name,
        "company": user.company,
        "role": user.role,
        "locale": user.locale,
        "is_active": user.is_active,
        "created_at": utc_iso(user.created_at),
    }


def project_out(project: Project) -> dict[str, Any]:
    return {
        "id": project.id,
        "user_id": project.user_id,
        "name": project.name,
        "description": project.description,
        "product_id": project.product_id,
        "market_code": project.market_code,
        "created_at": utc_iso(project.created_at),
        "updated_at": utc_iso(project.updated_at),
    }


def product_out(product: Product) -> dict[str, Any]:
    return {
        "id": product.id,
        "hs_code": product.hs_code,
        "name_en": product.name_en,
        "name_zh": product.name_zh,
        "category": product.category,
        "description_en": product.description_en,
        "description_zh": product.description_zh,
        "unit": product.unit,
        "keywords": list(product.keywords or []),
        "created_at": utc_iso(product.created_at),
    }


def country_base(country: Country) -> dict[str, Any]:
    return {
        "code": country.code,
        "iso2": country.iso2,
        "name_en": country.name_en,
        "name_zh": country.name_zh,
        "region": country.region,
        "income_level": country.income_level,
        "capital": country.capital,
        "latitude": country.latitude,
        "longitude": country.longitude,
    }


def competitor_out(c: Competitor) -> dict[str, Any]:
    return {
        "id": c.id,
        "product_id": c.product_id,
        "name": c.name,
        "marketplace": c.marketplace,
        "price": c.price,
        "currency": c.currency,
        "rating": c.rating,
        "reviews_count": c.reviews_count,
        "monthly_sales": c.monthly_sales,
        "revenue_estimate": c.revenue_estimate,
        "url": c.url,
        "source_type": c.source_type,
        "notes": c.notes,
        "created_at": utc_iso(c.created_at),
    }


def supplier_out(s: Supplier) -> dict[str, Any]:
    return {
        "id": s.id,
        "product_id": s.product_id,
        "name": s.name,
        "country_code": s.country_code,
        "contact": s.contact,
        "price_per_unit": s.price_per_unit,
        "currency": s.currency,
        "moq": s.moq,
        "lead_time_days": s.lead_time_days,
        "on_time_rate_pct": s.on_time_rate_pct,
        "defect_rate_pct": s.defect_rate_pct,
        "certifications": s.certifications,
        "verification_status": s.verification_status,
        "verified_source": s.verified_source,
        "notes": s.notes,
        "created_at": utc_iso(s.created_at),
    }


def execution_out(e: AgentExecution) -> dict[str, Any]:
    return {
        "id": e.id,
        "agent_key": e.agent_key,
        "agent_name": e.agent_name,
        "status": e.status,
        "summary": e.summary,
        "duration_ms": e.duration_ms,
        "created_at": utc_iso(e.created_at),
        "error": e.error,
    }


def data_source_out(d: DataSource) -> dict[str, Any]:
    return {
        "id": d.id,
        "key": d.key,
        "name": d.name,
        "organization": d.organization,
        "url": d.url,
        "license": d.license,
        "description": d.description,
        "last_refreshed_at": utc_iso(d.last_refreshed_at),
        "record_count": d.record_count,
        "status": d.status,
        "notes": d.notes,
        "updated_at": utc_iso(d.updated_at),
    }
