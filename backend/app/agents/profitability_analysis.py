"""Profitability Analysis Agent — deterministic landed-cost / margin / break-even calculator."""

from __future__ import annotations

from typing import Any

from sqlalchemy.orm import Session

from app.agents.base import AgentInputError, AgentResult
from app.services import profitability


def run(db: Session, *, data: dict[str, Any] | None = None, compare: bool = False, **kwargs: Any) -> AgentResult:
    payload = dict(data or {})
    payload.update({k: v for k, v in kwargs.items() if v is not None and k not in ("user_id", "project_id")})
    try:
        if compare or (isinstance(payload.get("scenarios"), list) and payload["scenarios"]):
            result = profitability.compare_scenarios(db, payload["scenarios"])
            summary = f"Compared {len(result['scenarios'])} profitability scenarios in {result['currency']}; best: {result['best_scenario']} ({result['comparison_basis']})."
        else:
            if "unit_cost" not in payload or "selling_price" not in payload:
                raise AgentInputError(422, "unit_cost and selling_price are required.")
            result = profitability.calculate_profitability(db, payload)
            pu = result["per_unit"]
            summary = (
                f"Unit economics in {result['currency']}: profit {pu['profit']:.2f}/unit, margin {pu['profit_margin_pct']:.2f}%, "
                f"landed cost {pu['landed_cost']:.2f}, break-even price {pu['break_even_price']}."
            )
    except profitability.ProfitabilityError as exc:
        raise AgentInputError(exc.status_code, exc.detail) from exc
    sources = [
        {"name": "User-provided pricing assumptions", "url": "", "detail": "Unit cost, selling price and cost assumptions entered by the user."},
        {"name": "Reference exchange rates — Frankfurter (ECB) + ExchangeRate-API open access", "url": "https://api.frankfurter.app", "detail": "Stored USD-based reference rates for automatic currency conversion."},
    ]
    return AgentResult(output=result, sources=sources, summary=summary)
