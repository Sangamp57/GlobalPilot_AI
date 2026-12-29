"""Transparent weighted supplier evaluation on user-provided / demo-sample datasets."""

from __future__ import annotations

from typing import Any

from sqlalchemy.orm import Session

from app.models import Product, Supplier
from app.services.fx import convert, load_fx
from app.services.scoring import DEFAULT_SUPPLIER_WEIGHTS, grade_for, normalize_weights
from app.services.serializers import now_iso


def evaluate_suppliers(
    db: Session,
    product: Product,
    suppliers: list[Supplier],
    weights: dict[str, float] | None = None,
) -> dict[str, Any]:
    eff = normalize_weights(weights, DEFAULT_SUPPLIER_WEIGHTS)
    snap = load_fx(db)
    fx_detail = f"Stored snapshot {snap.date if snap else 'n/a'} ({snap.source if snap else 'n/a'}); indicative reference rates."
    sources = [
        {
            "name": "Supplier dataset (user-provided and/or demo sample)",
            "url": "",
            "detail": f"{len(suppliers)} supplier record(s) evaluated.",
        },
        {"name": "Reference exchange rates — Frankfurter (ECB) + ExchangeRate-API open access", "url": "https://api.frankfurter.app", "detail": fx_detail},
    ]
    base_disclaimer = (
        "Scores are relative to the evaluated supplier set and are computed only from the provided records "
        "(price, lead time, on-time rate, defect rate). GlobalPilot AI does not verify suppliers and did not invent any supplier data. "
        "A 'document_verified' status means the user recorded a verification source; it is not an independent audit by GlobalPilot AI."
    )
    if not suppliers:
        return {
            "product": {"id": product.id, "hs_code": product.hs_code, "name_en": product.name_en, "name_zh": product.name_zh},
            "weights": eff,
            "results": [],
            "assumptions": [],
            "evidence": [{"label": "Suppliers evaluated", "value": "0", "source": "Supplier dataset"}],
            "sources": sources,
            "disclaimer": base_disclaimer + " No supplier records are available for this product yet — add suppliers or import a CSV.",
            "generated_at": now_iso(),
        }

    priced: list[dict[str, Any]] = []
    for s in suppliers:
        try:
            price_usd = convert(db, s.price_per_unit, s.currency, "USD")
        except ValueError:
            price_usd = None
        priced.append({"row": s, "price_usd": price_usd})
    usable = [p for p in priced if p["price_usd"] is not None and p["price_usd"] > 0]
    skipped = len(priced) - len(usable)
    if not usable:
        return {
            "product": {"id": product.id, "hs_code": product.hs_code, "name_en": product.name_en, "name_zh": product.name_zh},
            "weights": eff,
            "results": [],
            "assumptions": [],
            "evidence": [{"label": "Suppliers evaluated", "value": "0 (no convertible prices)", "source": "Supplier dataset"}],
            "sources": sources,
            "disclaimer": base_disclaimer + " Supplier prices could not be converted to USD with stored reference rates.",
            "generated_at": now_iso(),
        }

    min_price = min(p["price_usd"] for p in usable)
    min_lead = min(max(p["row"].lead_time_days, 0) for p in usable)

    results: list[dict[str, Any]] = []
    for p in usable:
        s: Supplier = p["row"]
        price_usd = float(p["price_usd"])
        price_norm = min_price / price_usd * 100.0
        lead = max(int(s.lead_time_days), 0)
        delivery_norm = 100.0 if lead == 0 else min_lead / lead * 100.0 if min_lead > 0 else 100.0
        rel_missing = s.on_time_rate_pct is None
        rel_norm = float(s.on_time_rate_pct) if not rel_missing else 50.0
        qual_missing = s.defect_rate_pct is None
        qual_norm = (100.0 - float(s.defect_rate_pct)) if not qual_missing else 50.0
        norm = {"price": price_norm, "delivery": delivery_norm, "reliability": rel_norm, "quality": qual_norm}
        comps = {
            "price": {
                "raw": round(float(s.price_per_unit), 2), "unit": f"{s.currency} per unit", "raw_usd": round(price_usd, 4),
                "normalized": round(price_norm, 1), "weight": eff["price"], "contribution": round(price_norm * eff["price"], 2),
                "explanation": f"{s.currency} {s.price_per_unit:,.2f} = US${price_usd:,.2f} per unit; cheapest supplier in the set scores 100 (min_price_usd ÷ price_usd × 100).",
                "missing_data": False,
            },
            "delivery": {
                "raw": lead, "unit": "days lead time",
                "normalized": round(delivery_norm, 1), "weight": eff["delivery"], "contribution": round(delivery_norm * eff["delivery"], 2),
                "explanation": f"Quoted lead time of {lead} days; fastest supplier in the set scores 100 (min_lead_time ÷ lead_time × 100).",
                "missing_data": False,
            },
            "reliability": {
                "raw": s.on_time_rate_pct, "unit": "% on-time delivery",
                "normalized": round(rel_norm, 1), "weight": eff["reliability"], "contribution": round(rel_norm * eff["reliability"], 2),
                "explanation": (
                    f"On-time delivery rate of {s.on_time_rate_pct:.1f}% used directly as the 0–100 score."
                    if not rel_missing
                    else "On-time delivery rate not provided; neutral fallback score of 50 used and flagged."
                ),
                "missing_data": rel_missing,
            },
            "quality": {
                "raw": s.defect_rate_pct, "unit": "% defect rate",
                "normalized": round(qual_norm, 1), "weight": eff["quality"], "contribution": round(qual_norm * eff["quality"], 2),
                "explanation": (
                    f"Defect rate of {s.defect_rate_pct:.2f}% → score = 100 − defect_rate = {qual_norm:.1f}."
                    if not qual_missing
                    else "Defect rate not provided; neutral fallback score of 50 used and flagged."
                ),
                "missing_data": qual_missing,
            },
        }
        total = round(sum(norm[k] * eff[k] for k in eff), 1)
        flags: list[str] = []
        if s.verification_status == "demo_sample":
            flags.append("demo_sample")
        if s.verification_status != "document_verified":
            flags.append("unverified_supplier")
        if rel_missing:
            flags.append("missing_on_time_rate")
        if qual_missing:
            flags.append("missing_defect_rate")
        if s.currency.upper() != "USD":
            flags.append("price_converted_to_usd")
        results.append(
            {
                "rank": 0,
                "supplier_id": s.id,
                "name": s.name,
                "country_code": s.country_code,
                "total_score": total,
                "grade": grade_for(total),
                "verification_status": s.verification_status,
                "components": comps,
                "flags": flags,
            }
        )

    results.sort(key=lambda r: (-r["total_score"], r["components"]["price"]["raw_usd"]))
    for i, r in enumerate(results, start=1):
        r["rank"] = i

    demo_count = sum(1 for p in usable if p["row"].verification_status == "demo_sample")
    user_count = sum(1 for p in usable if p["row"].verification_status != "demo_sample")
    verified_docs = sum(1 for p in usable if p["row"].verification_status == "document_verified")
    unverified = len(usable) - verified_docs

    assumptions = [
        "Prices are converted to USD per unit using stored reference exchange rates: " + f"snapshot {snap.date if snap else 'n/a'} ({snap.source if snap else 'n/a'}).",
        "Price score = cheapest price in the set ÷ supplier price × 100 (lowest price = 100).",
        "Delivery score = shortest lead time in the set ÷ supplier lead time × 100 (fastest = 100).",
        "Reliability score = on-time delivery rate in percent; missing values use a neutral 50 and are flagged.",
        "Quality score = 100 − defect rate (%); missing values use a neutral 50 and are flagged.",
        f"Total score = weighted sum with effective weights: {', '.join(f'{k} {v:.2f}' for k, v in eff.items())}. Grades: A ≥ 80, B ≥ 65, C ≥ 50, else D.",
        "Scores are relative to the suppliers in this evaluation; adding or removing suppliers changes the normalized components.",
    ]
    evidence = [
        {"label": "Suppliers evaluated", "value": f"{len(usable)} ({user_count} user-provided, {demo_count} demo sample)", "source": "Supplier dataset"},
        {"label": "Lowest price in set", "value": f"US${min_price:,.2f} per unit", "source": "Supplier dataset + FX conversion"},
        {"label": "Shortest lead time in set", "value": f"{min_lead} days", "source": "Supplier dataset"},
        {"label": "Verification status", "value": f"{verified_docs} document_verified, {unverified} unverified", "source": "Supplier dataset"},
        {"label": "Effective weights", "value": ", ".join(f"{k} {v:.2f}" for k, v in eff.items()), "source": "User input / defaults"},
    ]
    if skipped:
        evidence.append({"label": "Suppliers skipped", "value": f"{skipped} (price could not be converted)", "source": "Currency conversion"})
    disclaimer = base_disclaimer
    if demo_count:
        disclaimer += f" {demo_count} of {len(usable)} supplier records are fictional demo sample data (verification_status = 'demo_sample') intended only to demonstrate the workflow."
    return {
        "product": {"id": product.id, "hs_code": product.hs_code, "name_en": product.name_en, "name_zh": product.name_zh},
        "weights": eff,
        "results": results,
        "assumptions": assumptions,
        "evidence": evidence,
        "sources": sources,
        "disclaimer": disclaimer,
        "generated_at": now_iso(),
    }
