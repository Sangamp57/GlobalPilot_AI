"""Download annual import values by HS4 product and reporter from the UN Comtrade public preview API.

Constraints of the free preview endpoint (verified 2026-12):
  * one period per request (``period=YYYY``)
  * at most 500 records per response  -> reporters are split into two batches
  * short-term rate limiting           -> requests are throttled and retried with backoff

Raw responses are cached per (batch, year) under ``backend/data/raw/comtrade`` so the
download is resumable and repeatable without hitting the API again.

Usage:
    python backend/scripts/data/download_comtrade.py                # all years, resume
    python backend/scripts/data/download_comtrade.py --force        # re-download everything
    python backend/scripts/data/download_comtrade.py --years 2024,2025
"""

from __future__ import annotations

import argparse
import json
import sys
import time
from datetime import datetime, timezone
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from catalog import COMTRADE_BATCH_A, COMTRADE_BATCH_B, PRODUCTS, YEARS  # noqa: E402
from http_util import HttpError, fetch_json  # noqa: E402

BACKEND_DIR = Path(__file__).resolve().parents[2]
RAW_DIR = BACKEND_DIR / "data" / "raw" / "comtrade"
BASE_URL = "https://comtradeapi.un.org/public/v1/preview/C/A/HS"
BATCHES = {"A": COMTRADE_BATCH_A, "B": COMTRADE_BATCH_B}


def build_url(reporters: list[int], year: int) -> str:
    codes = ",".join(p["hs_code"] for p in PRODUCTS)
    reps = ",".join(f"{c:03d}" if c < 100 else str(c) for c in reporters)
    return (
        f"{BASE_URL}?reporterCode={reps}&period={year}&partnerCode=0"
        f"&cmdCode={codes}&flowCode=M"
    )


def cache_path(batch: str, year: int) -> Path:
    return RAW_DIR / f"comtrade_{batch}_{year}.json"


def is_valid_cache(path: Path) -> bool:
    if not path.exists() or path.stat().st_size < 50:
        return False
    try:
        doc = json.loads(path.read_text(encoding="utf-8"))
        return isinstance(doc.get("payload", {}).get("data"), list) and len(doc["payload"]["data"]) > 0
    except Exception:
        return False


def download_year(batch: str, year: int, *, force: bool, sleep_s: float, verbose: bool = True) -> dict:
    path = cache_path(batch, year)
    if not force and is_valid_cache(path):
        doc = json.loads(path.read_text(encoding="utf-8"))
        return {"batch": batch, "year": year, "status": "cached", "rows": len(doc["payload"]["data"])}
    url = build_url(BATCHES[batch], year)
    try:
        payload = fetch_json(url, timeout=120.0, max_retries=6, base_delay=sleep_s * 2)
    except HttpError as exc:
        return {"batch": batch, "year": year, "status": "error", "http_status": exc.status, "error": str(exc)[:300]}
    except Exception as exc:  # network errors etc.
        return {"batch": batch, "year": year, "status": "error", "error": repr(exc)[:300]}
    rows = payload.get("data") or []
    doc = {
        "fetched_at": datetime.now(timezone.utc).isoformat(),
        "source": "UN Comtrade public preview API (C/A/HS, partner=World, flow=Imports)",
        "url": url,
        "batch": batch,
        "year": year,
        "payload": payload,
    }
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(doc, ensure_ascii=False), encoding="utf-8")
    return {"batch": batch, "year": year, "status": "downloaded", "rows": len(rows)}


def main() -> int:
    parser = argparse.ArgumentParser(description="Download UN Comtrade annual import panel (HS4 x reporters).")
    parser.add_argument("--years", default="", help="Comma separated years (default: all catalog years)")
    parser.add_argument("--batches", default="A,B", help="Comma separated batches (default: A,B)")
    parser.add_argument("--force", action="store_true", help="Ignore cached raw responses")
    parser.add_argument("--sleep", type=float, default=3.0, help="Seconds between live requests")
    args = parser.parse_args()

    years = [int(y) for y in args.years.split(",") if y.strip()] if args.years else YEARS
    batches = [b.strip().upper() for b in args.batches.split(",") if b.strip()]
    RAW_DIR.mkdir(parents=True, exist_ok=True)

    summary = []
    first_live = True
    for batch in batches:
        for year in years:
            if not args.force and is_valid_cache(cache_path(batch, year)):
                res = download_year(batch, year, force=False, sleep_s=args.sleep)
            else:
                if not first_live:
                    time.sleep(args.sleep)
                res = download_year(batch, year, force=args.force, sleep_s=args.sleep)
                first_live = False
            summary.append(res)
            print(json.dumps(res), flush=True)
    ok = sum(1 for s in summary if s["status"] in ("downloaded", "cached"))
    print(f"Done: {ok}/{len(summary)} batch-years available.")
    return 0 if ok == len(summary) else 1


if __name__ == "__main__":
    raise SystemExit(main())
