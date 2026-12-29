"""Build cleaned, validated and reproducible datasets from cached raw downloads.

Inputs (raw, git-ignored):
    backend/data/raw/comtrade/comtrade_<batch>_<year>.json
    backend/data/raw/worldbank/worldbank_indicators_<group>.json
    backend/data/raw/fx/fx_latest.json

Outputs (processed, committed when redistribution is permitted):
    backend/data/processed/trade_statistics.csv
    backend/data/processed/country_indicators.csv
    backend/data/processed/countries.csv
    backend/data/processed/products.csv
    backend/data/processed/fx_rates.csv
    backend/data/processed/data_quality_report.json
"""

from __future__ import annotations

import csv
import json
import sys
from collections import Counter, defaultdict
from datetime import datetime, timezone
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from catalog import FX_CURRENCIES, INDICATORS, MARKETS, PRODUCTS, YEARS  # noqa: E402

BACKEND_DIR = Path(__file__).resolve().parents[2]
RAW_DIR = BACKEND_DIR / "data" / "raw"
OUT_DIR = BACKEND_DIR / "data" / "processed"

MAX_REASONABLE_USD = 5e12  # 5 trillion USD per product-country-year; above this is treated as an outlier


def _write_csv(path: Path, fieldnames: list[str], rows: list[dict]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("w", newline="", encoding="utf-8") as fh:
        writer = csv.DictWriter(fh, fieldnames=fieldnames, extrasaction="ignore")
        writer.writeheader()
        for row in rows:
            writer.writerow(row)


def _to_float(value) -> float | None:
    if value is None or value == "":
        return None
    try:
        f = float(value)
    except (TypeError, ValueError):
        return None
    if f != f:  # NaN
        return None
    return f


def build_products() -> list[dict]:
    rows = []
    for p in PRODUCTS:
        rows.append(
            {
                "hs_code": p["hs_code"],
                "name_en": p["name_en"],
                "name_zh": p["name_zh"],
                "category": p["category"],
                "description_en": p["description_en"],
                "description_zh": p["description_zh"],
                "unit": p["unit"],
                "keywords": "|".join(p["keywords"]),
            }
        )
    _write_csv(
        OUT_DIR / "products.csv",
        ["hs_code", "name_en", "name_zh", "category", "description_en", "description_zh", "unit", "keywords"],
        rows,
    )
    return rows


def build_countries() -> list[dict]:
    rows = [
        {
            "code": m["code"], "iso2": m["iso2"], "comtrade_code": m["comtrade_code"],
            "name_en": m["name_en"], "name_zh": m["name_zh"], "region": m["region"],
            "income_level": m["income_level"], "capital": m["capital"],
            "latitude": m["latitude"], "longitude": m["longitude"],
        }
        for m in MARKETS
    ]
    _write_csv(
        OUT_DIR / "countries.csv",
        ["code", "iso2", "comtrade_code", "name_en", "name_zh", "region", "income_level", "capital", "latitude", "longitude"],
        rows,
    )
    return rows


def build_trade() -> tuple[list[dict], dict]:
    raw_dir = RAW_DIR / "comtrade"
    m49_to_iso3 = {int(m["comtrade_code"]): m["code"] for m in MARKETS}
    hs_set = {p["hs_code"] for p in PRODUCTS}
    year_set = set(YEARS)

    stats = Counter()
    records: dict[tuple[str, str, int], dict] = {}
    per_year = defaultdict(set)
    per_country = defaultdict(set)

    files = sorted(raw_dir.glob("comtrade_*.json")) if raw_dir.exists() else []
    for path in files:
        try:
            doc = json.loads(path.read_text(encoding="utf-8"))
        except Exception:
            stats["files_unreadable"] += 1
            continue
        rows = (doc.get("payload") or {}).get("data") or []
        fetched_at = doc.get("fetched_at") or ""
        for row in rows:
            stats["raw_rows"] += 1
            if row.get("flowCode") != "M":
                stats["dropped_not_import_flow"] += 1
                continue
            partner = row.get("partnerCode")
            if partner is None or int(partner) != 0:
                stats["dropped_not_world_partner"] += 1
                continue
            hs = str(row.get("cmdCode") or "")
            if hs not in hs_set:
                stats["dropped_unknown_hs"] += 1
                continue
            reporter = int(row.get("reporterCode") or -1)
            iso3 = m49_to_iso3.get(reporter)
            if not iso3:
                stats["dropped_unknown_reporter"] += 1
                continue
            year = int(row.get("refYear") or 0)
            if year not in year_set:
                stats["dropped_year_out_of_range"] += 1
                continue
            value = _to_float(row.get("primaryValue"))
            if value is None:
                stats["dropped_missing_value"] += 1
                continue
            if value <= 0:
                stats["dropped_non_positive_value"] += 1
                continue
            if value > MAX_REASONABLE_USD:
                stats["dropped_outlier_value"] += 1
                continue
            net_weight = _to_float(row.get("netWgt"))
            if net_weight is not None and net_weight <= 0:
                net_weight = None
            quantity = _to_float(row.get("qty"))
            if quantity is not None and quantity <= 0:
                quantity = None
            key = (hs, iso3, year)
            clean = {
                "product_hs": hs, "country_code": iso3, "year": year, "flow": "M",
                "trade_value_usd": round(value, 2),
                "net_weight_kg": round(net_weight, 3) if net_weight is not None else "",
                "quantity": round(quantity, 3) if quantity is not None else "",
                "quantity_unit": (row.get("qtyUnitAbbr") or "") if quantity is not None else "",
                "source": "UN Comtrade (public preview API)",
                "retrieved_at": fetched_at,
            }
            if key in records:
                stats["duplicates_removed"] += 1
                # keep the most recently retrieved observation
                if clean["retrieved_at"] >= records[key]["retrieved_at"]:
                    records[key] = clean
                continue
            records[key] = clean
            stats["clean_rows"] += 1
            per_year[year].add(iso3)
            per_country[iso3].add(hs)

    out_rows = sorted(records.values(), key=lambda r: (r["product_hs"], r["country_code"], r["year"]))
    _write_csv(
        OUT_DIR / "trade_statistics.csv",
        ["product_hs", "country_code", "year", "flow", "trade_value_usd", "net_weight_kg", "quantity", "quantity_unit", "source", "retrieved_at"],
        out_rows,
    )
    meta = {
        "raw_files": len(files),
        "counts": dict(stats),
        "rows_after_cleaning": len(out_rows),
        "reporters_with_data": sorted(per_country.keys()),
        "reporters_without_data": sorted({m["code"] for m in MARKETS} - set(per_country.keys())),
        "products_with_data": sorted({r["product_hs"] for r in out_rows}),
        "years_with_data": sorted(per_year.keys()),
        "reporters_per_year": {str(y): len(v) for y, v in sorted(per_year.items())},
        "series_count": len({(r["product_hs"], r["country_code"]) for r in out_rows}),
    }
    return out_rows, meta


def build_indicators() -> tuple[list[dict], dict]:
    raw_dir = RAW_DIR / "worldbank"
    codes = {m["code"] for m in MARKETS}
    year_set = set(YEARS)
    rows: dict[tuple[str, str, int], dict] = {}
    stats = Counter()
    files = sorted(raw_dir.glob("worldbank_indicators_*.json")) if raw_dir.exists() else []
    for path in files:
        doc = json.loads(path.read_text(encoding="utf-8"))
        payload = doc.get("payload")
        data = payload[1] if isinstance(payload, list) and len(payload) > 1 and isinstance(payload[1], list) else []
        for item in data:
            stats["raw_rows"] += 1
            iso3 = (item.get("countryiso3code") or "").upper()
            if iso3 not in codes:
                stats["dropped_unknown_country"] += 1
                continue
            ind = item.get("indicator", {}).get("id")
            if ind not in INDICATORS:
                stats["dropped_unknown_indicator"] += 1
                continue
            try:
                year = int(item.get("date"))
            except (TypeError, ValueError):
                stats["dropped_bad_year"] += 1
                continue
            if year not in year_set:
                stats["dropped_year_out_of_range"] += 1
                continue
            value = _to_float(item.get("value"))
            if value is None:
                stats["dropped_missing_value"] += 1
                continue
            key = (iso3, ind, year)
            if key in rows:
                stats["duplicates_removed"] += 1
            rows[key] = {
                "country_code": iso3, "indicator_code": ind, "indicator_name": INDICATORS[ind],
                "year": year, "value": value, "source": "World Bank WDI (API v2)",
                "retrieved_at": doc.get("fetched_at") or "",
            }
            stats["clean_rows"] += 1
    out = sorted(rows.values(), key=lambda r: (r["country_code"], r["indicator_code"], r["year"]))
    _write_csv(
        OUT_DIR / "country_indicators.csv",
        ["country_code", "indicator_code", "indicator_name", "year", "value", "source", "retrieved_at"],
        out,
    )
    by_ind = Counter(r["indicator_code"] for r in out)
    return out, {"raw_files": len(files), "counts": dict(stats), "rows_after_cleaning": len(out), "by_indicator": dict(by_ind)}


def build_fx() -> tuple[list[dict], dict]:
    path = RAW_DIR / "fx" / "fx_latest.json"
    rows = []
    meta = {"available": False}
    if not path.exists():
        return rows, meta
    doc = json.loads(path.read_text(encoding="utf-8"))
    rates = doc.get("rates") or {}
    rate_sources = doc.get("rate_sources") or {}
    rate_date = doc.get("date") or ""
    fallback_date = ((doc.get("sources") or {}).get("fallback") or {}).get("date")
    for quote in FX_CURRENCIES:
        if quote in rates and float(rates[quote]) > 0:
            rate = float(rates[quote])
        else:
            continue
        source = rate_sources.get(quote, "Frankfurter (ECB reference rates)")
        rows.append(
            {
                "base_currency": "USD", "quote_currency": quote, "rate": rate,
                "rate_date": rate_date if "Frankfurter" in source or not fallback_date else "latest",
                "source": source,
                "retrieved_at": doc.get("fetched_at") or "",
            }
        )
    _write_csv(
        OUT_DIR / "fx_rates.csv",
        ["base_currency", "quote_currency", "rate", "rate_date", "source", "retrieved_at"],
        rows,
    )
    meta = {"available": True, "rate_date": rate_date, "currencies": [r["quote_currency"] for r in rows]}
    return rows, meta


def main() -> int:
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    products = build_products()
    countries = build_countries()
    trade, trade_meta = build_trade()
    indicators, ind_meta = build_indicators()
    fx, fx_meta = build_fx()
    report = {
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "products": {"rows": len(products)},
        "countries": {"rows": len(countries)},
        "trade_statistics": trade_meta,
        "country_indicators": ind_meta,
        "fx_rates": fx_meta,
        "validation_rules": [
            "flowCode must be M (imports) and partnerCode must be 0 (World)",
            "cmdCode must be one of the 20 catalog HS4 products and reporterCode a catalog market",
            "refYear between 2015 and 2025",
            "primaryValue must be present, positive and <= 5e12 USD",
            "duplicate (product, country, year) rows removed, latest retrieval kept",
            "non-positive net weight / quantity treated as missing",
            "World Bank: value present, catalog country and indicator, year 2015-2025, deduplicated",
            "FX: only catalog currencies with positive rates, USD base",
        ],
    }
    (OUT_DIR / "data_quality_report.json").write_text(json.dumps(report, indent=2, ensure_ascii=False), encoding="utf-8")
    print(json.dumps({k: report[k] for k in ("trade_statistics", "country_indicators", "fx_rates")}, indent=2, ensure_ascii=False)[:3500])
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
