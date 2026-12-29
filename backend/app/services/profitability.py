"""Deterministic unit-economics / profitability calculator (pure arithmetic, no LLM)."""

from __future__ import annotations

from typing import Any

from sqlalchemy.orm import Session

from app.services.fx import convert, load_fx
from app.services.serializers import now_iso


class ProfitabilityError(ValueError):
    def __init__(self, status_code: int, detail: str):
        super().__init__(detail)
        self.status_code = status_code
        self.detail = detail


def _r2(v: float) -> float:
    return round(float(v) + 0.0, 2)


def calculate_profitability(db: Session, data: dict[str, Any]) -> dict[str, Any]:
    unit_cost = float(data["unit_cost"])
    currency = str(data.get("currency") or "USD").upper()
    selling_price = float(data["selling_price"])
    freight = float(data.get("freight_per_unit") or 0.0)
    duty_pct = float(data.get("duty_rate_pct") or 0.0)
    platform_pct = float(data.get("platform_fee_pct") if data.get("platform_fee_pct") is not None else 8.0)
    payment_pct = float(data.get("payment_fee_pct") if data.get("payment_fee_pct") is not None else 2.5)
    marketing = float(data.get("marketing_per_unit") or 0.0)
    other = float(data.get("other_per_unit") or 0.0)
    units_per_month = int(data.get("units_per_month") or 100)
    quantity = int(data.get("quantity") or units_per_month)

    snap = load_fx(db)
    if snap is None or currency not in snap.usd_rates:
        raise ProfitabilityError(400, f"Unsupported currency '{currency}'. Supported currencies: {', '.join(sorted(snap.usd_rates)) if snap else 'none (FX data missing)'}.")

    exchange_rate = data.get("exchange_rate")
    if exchange_rate is not None:
        exchange_rate = float(exchange_rate)
        if exchange_rate <= 0:
            raise ProfitabilityError(422, "exchange_rate must be positive")
        exchange_rate_source = "user-provided"
    else:
        try:
            exchange_rate = convert(db, 1.0, "CNY", currency)
        except ValueError as exc:
            raise ProfitabilityError(400, str(exc)) from exc
        snap = load_fx(db)
        exchange_rate_source = f"automatic from stored reference rates ({snap.source}, {snap.date})" if snap else "automatic from stored reference rates"

    unit_cost_selling = unit_cost * exchange_rate
    duty = duty_pct / 100.0 * unit_cost_selling
    landed_cost = unit_cost_selling + freight + duty
    platform_fee = selling_price * platform_pct / 100.0
    payment_fee = selling_price * payment_pct / 100.0
    total_cost = landed_cost + platform_fee + payment_fee + marketing + other
    profit = selling_price - total_cost
    margin_pct = profit / selling_price * 100.0 if selling_price > 0 else 0.0
    roi_pct = profit / total_cost * 100.0 if total_cost > 0 else None
    fee_sum = platform_pct + payment_pct
    break_even = (landed_cost + marketing + other) / (1.0 - fee_sum / 100.0) if fee_sum < 100.0 else None

    warnings: list[str] = []
    if margin_pct < 0:
        warnings.append("Loss-making: total cost per unit exceeds the selling price under these assumptions.")
    if duty_pct == 0:
        warnings.append("Duty rate is 0%: no duty was provided. Tariff rates are not included in GlobalPilot AI — verify the official duty rate for this HS code and destination before relying on the result.")
    if exchange_rate_source != "user-provided":
        warnings.append("The exchange rate was filled automatically from stored reference rates; it is indicative, not a transaction rate.")
    if fee_sum >= 60:
        warnings.append(f"Platform + payment fees total {fee_sum:.1f}% of the selling price, which heavily reduces margin.")
    if marketing + other > selling_price:
        warnings.append("Marketing and other per-unit costs exceed the selling price.")
    if freight + duty > unit_cost_selling * 2:
        warnings.append("Freight and duty exceed twice the product cost; check shipping and duty assumptions.")

    per_unit = {
        "selling_price": _r2(selling_price),
        "unit_cost_cny": _r2(unit_cost),
        "unit_cost_selling": _r2(unit_cost_selling),
        "freight": _r2(freight),
        "duty": _r2(duty),
        "platform_fee": _r2(platform_fee),
        "payment_fee": _r2(payment_fee),
        "marketing": _r2(marketing),
        "other_costs": _r2(other),
        "landed_cost": _r2(landed_cost),
        "total_cost": _r2(total_cost),
        "profit": _r2(profit),
        "profit_margin_pct": _r2(margin_pct),
        "roi_pct": _r2(roi_pct) if roi_pct is not None else None,
        "break_even_price": _r2(break_even) if break_even is not None else None,
    }

    # Monthly and order totals are derived from the rounded per-unit figures so that the displayed numbers reconcile exactly.
    pu_revenue = per_unit["selling_price"]
    pu_cost = per_unit["total_cost"]
    pu_profit = per_unit["profit"]

    inputs = {
        "product_id": data.get("product_id"),
        "scenario_name": data.get("scenario_name") or data.get("name"),
        "unit_cost_cny": _r2(unit_cost),
        "currency": currency,
        "exchange_rate": round(exchange_rate, 6),
        "exchange_rate_source": exchange_rate_source,
        "selling_price": _r2(selling_price),
        "freight_per_unit": _r2(freight),
        "duty_rate_pct": duty_pct,
        "platform_fee_pct": platform_pct,
        "payment_fee_pct": payment_pct,
        "marketing_per_unit": _r2(marketing),
        "other_per_unit": _r2(other),
        "units_per_month": units_per_month,
        "quantity": quantity,
    }
    assumptions = [
        f"All amounts are per unit in {currency}, except unit_cost which is entered in CNY.",
        f"Unit cost converted at 1 CNY = {exchange_rate:.6f} {currency} ({exchange_rate_source}).",
        "Duty is approximated as duty_rate_pct × converted product cost (CIF value excludes freight and insurance here).",
        "Platform and payment fees are calculated as percentages of the selling price.",
        "Landed cost = product cost + freight + duty; total cost adds platform fee, payment fee, marketing and other costs.",
        "Break-even price solves selling_price = (landed cost + marketing + other) + (platform% + payment%) × selling_price.",
        f"Monthly totals assume {units_per_month} units; order totals assume {quantity} units (quantity defaults to units_per_month).",
    ]
    classification = {
        "verified": [
            "unit_cost (CNY) — user input",
            "selling_price — user input",
            "freight, duty rate, platform/payment fees, marketing and other costs — user assumptions",
        ],
        "estimated": [
            "exchange_rate — " + ("user input" if exchange_rate_source == "user-provided" else "auto-filled from stored reference rates (indicative)"),
            "all outputs — deterministic estimates derived from the assumptions above; duty and fees are not official assessments",
        ],
        "note": "Figures are estimates based on the stated assumptions. GlobalPilot AI does not provide official tariff rates, tax advice or guaranteed margins.",
    }

    return {
        "saving_id": None,
        "inputs": inputs,
        "per_unit": per_unit,
        "monthly": {
            "units": units_per_month,
            "revenue": _r2(pu_revenue * units_per_month),
            "total_cost": _r2(pu_cost * units_per_month),
            "profit": _r2(pu_profit * units_per_month),
        },
        "order": {
            "units": quantity,
            "revenue": _r2(pu_revenue * quantity),
            "total_cost": _r2(pu_cost * quantity),
            "profit": _r2(pu_profit * quantity),
        },
        "currency": currency,
        "classification": classification,
        "assumptions": assumptions,
        "warnings": warnings,
        "generated_at": now_iso(),
    }


def compare_scenarios(db: Session, scenarios: list[dict[str, Any]]) -> dict[str, Any]:
    if len(scenarios) < 2 or len(scenarios) > 6:
        raise ProfitabilityError(422, "Provide between 2 and 6 scenarios to compare.")
    results: list[dict[str, Any]] = []
    currencies = set()
    for idx, sc in enumerate(scenarios):
        name = str(sc.get("name") or f"Scenario {idx + 1}").strip()[:120] or f"Scenario {idx + 1}"
        payload = {k: v for k, v in sc.items() if k not in ("name",)}
        payload["scenario_name"] = name
        payload["product_id"] = sc.get("product_id")
        res = calculate_profitability(db, payload)
        currencies.add(res["currency"])
        results.append({"name": name, **res})
    if len(currencies) > 1:
        raise ProfitabilityError(422, f"All scenarios must use the same selling currency (got {', '.join(sorted(currencies))}).")
    best = max(results, key=lambda r: (r["per_unit"]["profit"], r["per_unit"]["profit_margin_pct"]))
    return {
        "currency": results[0]["currency"],
        "scenarios": results,
        "best_scenario": best["name"],
        "comparison_basis": "highest profit per unit (ties broken by profit margin)",
        "generated_at": now_iso(),
    }
