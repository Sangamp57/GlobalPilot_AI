"""Country reference and profile endpoints (public)."""

from __future__ import annotations

from fastapi import APIRouter, Query
from sqlalchemy import func, select

from app.api.v1.common import get_country_or_404
from app.core.deps import DbSession
from app.models import Country, CountryIndicator
from app.services import scoring
from app.services.serializers import country_base

router = APIRouter(prefix="/countries", tags=["countries"])

_LATEST_INDICATOR_MAP = {
    "NY.GDP.MKTP.CD": "latest_gdp_usd",
    "NY.GDP.PCAP.CD": "latest_gdp_per_capita_usd",
    "SP.POP.TOTL": "latest_population",
    "FP.CPI.TOTL.ZG": "latest_inflation_pct",
    "IT.NET.USER.ZS": "latest_internet_pct",
}


def _enrich(countries: list[Country], db) -> list[dict]:
    codes = [c.code for c in countries]
    rows = db.execute(
        select(CountryIndicator.country_code, CountryIndicator.indicator_code, CountryIndicator.year, CountryIndicator.value)
        .where(CountryIndicator.country_code.in_(codes), CountryIndicator.indicator_code.in_(list(_LATEST_INDICATOR_MAP.keys())))
    ).all()
    latest: dict[tuple[str, str], tuple[int, float]] = {}
    for code, ind, year, value in rows:
        cur = latest.get((code, ind))
        if cur is None or year > cur[0]:
            latest[(code, ind)] = (int(year), float(value))
    out = []
    for c in countries:
        item = country_base(c)
        years = []
        for ind, field in _LATEST_INDICATOR_MAP.items():
            val = latest.get((c.code, ind))
            item[field] = val[1] if val else None
            if val:
                years.append(val[0])
        item["latest_year"] = max(years) if years else None
        out.append(item)
    return out


@router.get("")
def list_countries(db: DbSession, region: str | None = None):
    stmt = select(Country).order_by(Country.name_en)
    if region:
        stmt = stmt.where(func.lower(Country.region) == region.lower())
    return _enrich(list(db.scalars(stmt).all()), db)


@router.get("/{code}")
def country_detail(code: str, db: DbSession, product_id: int | None = None):
    country = get_country_or_404(db, code)
    product = None
    if product_id is not None:
        from app.api.v1.common import get_product_or_404

        product = get_product_or_404(db, product_id)
    profile = scoring.country_profile(db, country, product)
    from app.models import TradeStatistic

    trade_available = bool(
        db.scalar(select(func.count(TradeStatistic.id)).where(TradeStatistic.country_code == country.code, TradeStatistic.flow == "M")) or 0
    )
    enriched = _enrich([country], db)[0]
    return {**profile, "country": enriched, "trade_available": trade_available}
