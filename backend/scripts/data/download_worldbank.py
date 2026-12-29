"""Download World Bank WDI macro indicators for the tracked markets.

API v2 (no key): https://api.worldbank.org/v2/country/{ISO3;...}/indicator/{codes}?source=2&date=2015:2025&per_page=20000
Raw JSON is cached under ``backend/data/raw/worldbank``.
"""

from __future__ import annotations

import json
import sys
from datetime import datetime, timezone
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from catalog import INDICATORS, MARKETS, YEARS  # noqa: E402
from http_util import fetch_json  # noqa: E402

BACKEND_DIR = Path(__file__).resolve().parents[2]
RAW_DIR = BACKEND_DIR / "data" / "raw" / "worldbank"
BASE_URL = "https://api.worldbank.org/v2"


def download() -> dict:
    RAW_DIR.mkdir(parents=True, exist_ok=True)
    countries = ";".join(m["code"] for m in MARKETS)
    indicators = ";".join(INDICATORS.keys())
    years = f"{min(YEARS)}:{max(YEARS)}"
    results = {}
    # Split indicators in two groups to keep responses comfortably below pagination limits.
    groups = {"a": list(INDICATORS.keys())[:7], "b": list(INDICATORS.keys())[7:]}
    for group, codes in groups.items():
        url = (
            f"{BASE_URL}/country/{countries}/indicator/{';'.join(codes)}"
            f"?source=2&date={years}&format=json&per_page=20000"
        )
        payload = fetch_json(url, timeout=120.0, max_retries=5, base_delay=5.0)
        path = RAW_DIR / f"worldbank_indicators_{group}.json"
        path.write_text(
            json.dumps(
                {
                    "fetched_at": datetime.now(timezone.utc).isoformat(),
                    "source": "World Bank World Development Indicators API v2",
                    "url": url,
                    "payload": payload,
                },
                ensure_ascii=False,
            ),
            encoding="utf-8",
        )
        rows = payload[1] if isinstance(payload, list) and len(payload) > 1 and isinstance(payload[1], list) else []
        results[group] = {"rows": len(rows), "pages": payload[0].get("pages") if rows else None}
        print(json.dumps({"group": group, "rows": len(rows), "pages": results[group]["pages"]}), flush=True)
    return results


if __name__ == "__main__":
    download()
    print("World Bank download complete.")
