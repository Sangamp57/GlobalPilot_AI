"""Currency conversion backed by FX rates stored in the database (USD base)."""

from __future__ import annotations

from dataclasses import dataclass

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import FxRate


@dataclass
class FxSnapshot:
    date: str
    source: str
    usd_rates: dict[str, float]  # units of currency per 1 USD


def load_fx(db: Session) -> FxSnapshot | None:
    rows = db.scalars(select(FxRate)).all()
    if not rows:
        return None
    usd_rates = {r.quote_currency: float(r.rate) for r in rows if r.rate and r.rate > 0}
    if "USD" not in usd_rates:
        usd_rates["USD"] = 1.0
    distinct_sources = sorted({r.source for r in rows if r.source})
    source_label = " + ".join(distinct_sources) if distinct_sources else "Frankfurter (ECB reference rates)"
    dates = sorted({r.rate_date for r in rows if r.rate_date})
    return FxSnapshot(date=dates[-1] if dates else "", source=source_label, usd_rates=usd_rates)


def rates_for_base(db: Session, base: str) -> dict:
    base = base.upper()
    snap = load_fx(db)
    if snap is None:
        raise ValueError("FX rates are not available. Load the dataset with the seed script first.")
    if base not in snap.usd_rates:
        raise ValueError(f"Unsupported base currency: {base}")
    base_per_usd = snap.usd_rates[base]
    rates = {code: round(rate / base_per_usd, 6) for code, rate in sorted(snap.usd_rates.items())}
    rates[base] = 1.0
    return {"base": base, "date": snap.date, "source": snap.source, "rates": rates}


def convert(db: Session, amount: float, from_currency: str, to_currency: str) -> float:
    """Convert an amount between currencies using USD-based stored rates. Raises ValueError if unsupported."""
    src, dst = from_currency.upper(), to_currency.upper()
    if src == dst:
        return float(amount)
    snap = load_fx(db)
    if snap is None:
        raise ValueError("FX rates are not available. Load the dataset with the seed script first.")
    if src not in snap.usd_rates:
        raise ValueError(f"Unsupported currency: {src}")
    if dst not in snap.usd_rates:
        raise ValueError(f"Unsupported currency: {dst}")
    usd_amount = float(amount) / snap.usd_rates[src]
    return usd_amount * snap.usd_rates[dst]


def rate_or_none(db: Session, from_currency: str, to_currency: str) -> float | None:
    try:
        return convert(db, 1.0, from_currency, to_currency)
    except ValueError:
        return None
