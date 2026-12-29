"""Download latest reference exchange rates.

Primary source: Frankfurter (https://api.frankfurter.app, ECB daily reference rates, USD base).
Currencies not covered by the ECB (e.g. SAR, AED, VND, NGN, KES, CLP, COP, PEN, ARS) are filled
from ExchangeRate-API's free open-access endpoint (https://open.er-api.com/v6/latest/USD).

The merged snapshot is cached at backend/data/raw/fx/fx_latest.json.
"""

from __future__ import annotations

import json
import sys
from datetime import datetime, timezone
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from catalog import FX_CURRENCIES  # noqa: E402
from http_util import fetch_json  # noqa: E402

BACKEND_DIR = Path(__file__).resolve().parents[2]
RAW_DIR = BACKEND_DIR / "data" / "raw" / "fx"
FRANKFURTER = "https://api.frankfurter.app"
ER_API = "https://open.er-api.com/v6/latest/USD"
SOURCE_FRANKFURTER = "Frankfurter (ECB reference rates)"
SOURCE_ER_API = "ExchangeRate-API open access"


def download() -> dict:
    RAW_DIR.mkdir(parents=True, exist_ok=True)
    now = datetime.now(timezone.utc).isoformat()
    primary = fetch_json(f"{FRANKFURTER}/latest?from=USD", timeout=40.0, max_retries=4, base_delay=4.0)
    primary_rates = primary.get("rates", {})
    rates: dict[str, float] = {"USD": 1.0}
    rate_sources: dict[str, str] = {"USD": SOURCE_FRANKFURTER}
    missing = []
    for code in FX_CURRENCIES:
        if code == "USD":
            continue
        if code in primary_rates and float(primary_rates[code]) > 0:
            rates[code] = float(primary_rates[code])
            rate_sources[code] = SOURCE_FRANKFURTER
        else:
            missing.append(code)

    fallback_date = None
    fallback_used = False
    if missing:
        try:
            secondary = fetch_json(ER_API, timeout=40.0, max_retries=3, base_delay=4.0)
            secondary_rates = secondary.get("rates", {}) if isinstance(secondary, dict) else {}
            fallback_date = secondary.get("time_last_update_utc") if isinstance(secondary, dict) else None
            for code in list(missing):
                if code in secondary_rates and float(secondary_rates[code]) > 0:
                    rates[code] = float(secondary_rates[code])
                    rate_sources[code] = SOURCE_ER_API
                    missing.remove(code)
                    fallback_used = True
        except Exception as exc:  # pragma: no cover - network dependent
            print(f"WARNING: fallback FX source unavailable: {exc!r}", flush=True)

    doc = {
        "fetched_at": now,
        "date": primary.get("date"),
        "sources": {
            "primary": {"name": SOURCE_FRANKFURTER, "url": f"{FRANKFURTER}/latest?from=USD"},
            "fallback": {"name": SOURCE_ER_API, "url": ER_API, "date": fallback_date, "used": fallback_used},
        },
        "rates": rates,
        "rate_sources": rate_sources,
        "missing": missing,
    }
    (RAW_DIR / "fx_latest.json").write_text(json.dumps(doc, ensure_ascii=False), encoding="utf-8")
    print(json.dumps({"date": primary.get("date"), "currencies": len(rates), "fallback_used": fallback_used, "missing": missing}))
    return doc


if __name__ == "__main__":
    download()
    print("FX download complete.")
