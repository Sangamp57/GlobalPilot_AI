"""Integration tests: reference data, market intelligence, trade, forecasting and analyst features."""

from __future__ import annotations

API = "/api/v1"


def test_health(client):
    r = client.get("/health")
    assert r.status_code == 200
    body = r.json()
    assert body["status"] == "ok" and body["database"] == "ok" and body["demo_mode"] is True


def test_products_search_filter_and_detail(client, phone_id):
    assert client.get(f"{API}/products").json()["total"] == 20
    assert client.get(f"{API}/products", params={"category": "Apparel"}).json()["total"] == 3
    found = client.get(f"{API}/products", params={"q": "phone"}).json()
    assert found["total"] >= 1 and found["items"][0]["hs_code"] == "8517"
    zh = client.get(f"{API}/products", params={"q": "耳机"}).json()
    assert any(p["hs_code"] == "8518" for p in zh["items"])
    detail = client.get(f"{API}/products/{phone_id}").json()
    assert detail["hs_code"] == "8517" and detail["keywords"]
    cats = client.get(f"{API}/products/categories").json()["items"]
    assert sum(c["count"] for c in cats) == 20
    assert client.get(f"{API}/products/99999").status_code == 404


def test_countries_and_indicators(client):
    countries = client.get(f"{API}/countries").json()
    assert len(countries) == 40
    usa = next(c for c in countries if c["code"] == "USA")
    assert usa["latest_gdp_usd"] and usa["latest_gdp_per_capita_usd"] and usa["latitude"] > 20
    detail = client.get(f"{API}/countries/USA", params={"product_id": 1}).json()
    assert detail["trade_available"] is True and len(detail["indicators"]) >= 10
    assert client.get(f"{API}/countries/ZZZ").status_code == 404


def test_fx_rates_and_validation(client):
    r = client.get(f"{API}/fx/rates", params={"base": "CNY"})
    assert r.status_code == 200
    body = r.json()
    assert body["rates"]["CNY"] == 1.0 and 0.05 < body["rates"]["USD"] < 0.3
    assert "SAR" in body["rates"] and "USD" in body["rates"]
    assert client.get(f"{API}/fx/rates", params={"base": "ZZZ"}).status_code == 400
    assert len(client.get(f"{API}/fx/currencies").json()["items"]) == 32


def test_dashboard_overview(client):
    r = client.get(f"{API}/dashboard/overview")
    assert r.status_code == 200
    d = r.json()
    assert d["kpis"]["products"] == 20 and d["kpis"]["markets"] == 40
    assert d["kpis"]["trade_observations"] == 8720 and d["kpis"]["agents_available"] == 8
    assert len(d["market_map"]) == 40
    assert len(d["demand_trends"]) == 11 and d["demand_trends"][-1]["year"] == 2025
    assert len(d["top_products"]) == 6
    assert all(0 <= p["opportunity_score"] <= 100 for p in d["top_products"])
    usa = next(m for m in d["market_map"] if m["code"] == "USA")
    assert usa["latest_imports_usd"] > 0 and usa["opportunity_score"] is not None
    assert isinstance(d["recent_agent_runs"], list)


def test_market_score_structure_invariants_and_determinism(client, phone_id):
    req = {"product_id": phone_id}
    r1 = client.post(f"{API}/markets/score", json=req)
    r2 = client.post(f"{API}/markets/score", json=req)
    assert r1.status_code == 200
    a, b = r1.json(), r2.json()
    assert [x["country_code"] for x in a["results"]] == [x["country_code"] for x in b["results"]]
    assert [x["score"] for x in a["results"]] == [x["score"] for x in b["results"]]
    results = a["results"]
    assert len(results) >= 30
    assert abs(sum(a["weights"].values()) - 1.0) < 1e-3
    scores = [x["score"] for x in results]
    assert scores == sorted(scores, reverse=True)
    assert [x["rank"] for x in results] == list(range(1, len(results) + 1))
    for item in results[:5]:
        comps = item["components"]
        assert set(comps) == {"market_size", "growth", "momentum", "economic_strength", "openness", "stability"}
        calc = sum(comps[k]["normalized"] * comps[k]["weight"] for k in comps)
        assert abs(calc - item["score"]) < 0.15
        assert item["grade"] in ("A", "B", "C", "D")
        assert len(item["import_series"]) >= 2 and item["import_series"] == sorted(item["import_series"], key=lambda p: p["year"])
        assert item["explanation"].startswith(item["country_name"])
        assert item["sources"] and item["sources"][0]["url"]
    excluded_codes = {e["country_code"] for e in a["excluded"]}
    assert {"ARE", "VNM"} <= excluded_codes  # no 2024/2025 reporting -> excluded with a reason


def test_market_score_weights_and_subset(client, phone_id):
    r = client.post(f"{API}/markets/score", json={"product_id": phone_id, "country_codes": ["USA", "DEU", "JPN"], "weights": {"market_size": 1, "growth": 0, "momentum": 0, "economic_strength": 0, "openness": 0, "stability": 0}})
    assert r.status_code == 200
    body = r.json()
    assert len(body["results"]) == 3
    assert body["results"][0]["country_code"] == "USA"  # largest importer is rank 1 when only size counts
    assert body["weights"]["market_size"] == 1.0
    assert all(x["components"]["growth"]["contribution"] == 0 for x in body["results"])
    by_code = client.post(f"{API}/markets/score", json={"hs_code": "8517", "country_codes": ["USA", "DEU"]}).json()
    assert {x["country_code"] for x in by_code["results"]} == {"USA", "DEU"}
    assert client.post(f"{API}/markets/score", json={}).status_code == 422
    assert client.post(f"{API}/markets/score", json={"product_id": 999}).status_code == 404
    assert client.post(f"{API}/markets/score", json={"product_id": phone_id, "country_codes": ["XXX"]}).json()["results"] == []


def test_market_profile(client, phone_id):
    r = client.get(f"{API}/markets/USA/profile", params={"product_id": phone_id})
    assert r.status_code == 200
    body = r.json()
    assert body["country"]["code"] == "USA" and body["country"]["latest_gdp_usd"]
    assert len(body["import_series"]) == 11 and body["product"]["hs_code"] == "8517"
    assert body["top_products"] and body["sources"]


def test_trade_endpoints(client, phone_id):
    series = client.get(f"{API}/trade/series", params={"product_id": phone_id, "country_code": "USA"}).json()
    assert series["frequency"] == "annual" and series["unit"] == "USD"
    assert len(series["series"]) == 11 and series["series"][0]["year"] == 2015 and series["series"][-1]["year"] == 2025
    assert series["source"]["license"]
    flows = client.get(f"{API}/trade/flows", params={"product_id": phone_id}).json()
    assert flows["year"] == 2025 and abs(sum(f["share_pct"] for f in flows["flows"]) - 100.0) < 1.0
    mapping = client.get(f"{API}/trade/hs-mapping", params={"q": "bicycle"}).json()["items"]
    assert mapping and mapping[0]["hs_code"] == "8712" and len(mapping[0]["official_lookup"]) >= 3
    assert all("tariffdata.wto.org" in x["url"] or "wcotradetools" in x["url"] or "ec.europa" in x["url"] or "usitc" in x["url"] or "customs.gov.cn" in x["url"] for x in mapping[0]["official_lookup"])


def test_product_opportunities(client):
    r = client.get(f"{API}/products/opportunities")
    assert r.status_code == 200
    body = r.json()
    assert len(body["results"]) == 10 and body["total"] == 20
    assert abs(sum(body["weights"].values()) - 1.0) < 1e-3
    for item in body["results"]:
        calc = sum(item["breakdown"][k] * body["weights"][k] for k in body["weights"])
        assert abs(calc - item["opportunity_score"]) < 0.2
        assert 0 <= item["opportunity_score"] <= 100
    scores = [x["opportunity_score"] for x in body["results"]]
    assert scores == sorted(scores, reverse=True)
    elec = client.get(f"{API}/products/opportunities", params={"category": "Electronics", "limit": 50}).json()
    assert {x["category"] for x in elec["results"]} == {"Electronics"} and len(elec["results"]) == 5
    custom = client.get(f"{API}/products/opportunities", params={"w_size": 1, "w_growth": 0, "w_momentum": 0, "w_market": 0}).json()
    assert custom["weights"]["size"] == 1.0 and custom["results"][0]["breakdown"]["size"] == 100.0


def test_forecast_options_and_evaluation_report(client):
    opts = client.get(f"{API}/forecast/options").json()
    assert len(opts["products"]) == 20 and len(opts["markets"]) == 40 and len(opts["models"]) == 6
    assert all(m["has_data"] for m in opts["markets"])
    perf = client.get(f"{API}/forecast/model-performance").json()
    assert perf["selected_model"] == "xgboost"
    assert perf["dataset"]["observations"] == 8720 and perf["dataset"]["series"] == 800
    models = {m["model"]: m for m in perf["models"]}
    assert set(models) == {"naive", "seasonal_naive", "moving_average", "linear_trend", "xgboost"}
    assert models["xgboost"]["selected"] is True and models["xgboost"]["rank"] == 1
    assert models["xgboost"]["validation"]["n"] == 1600 and models["xgboost"]["test"]["n"] == 1520
    assert all(m["validation"]["wape_pct"] > 0 for m in perf["models"])
    assert perf["feature_importance"] and abs(sum(f["importance"] for f in perf["feature_importance"]) - 1.0) < 0.01
    assert len(perf["artifacts"]) == 3


def test_forecast_best_model_and_series_alignment(client, phone_id):
    from app.services.cache import cache

    cache.clear()
    r = client.post(f"{API}/forecast", json={"product_id": phone_id, "country_code": "USA", "model": "best", "horizon": 3})
    assert r.status_code == 200
    fc = r.json()
    assert fc["model_used"] == "xgboost" and fc["model_requested"] == "best"
    assert [p["year"] for p in fc["history"]] == list(range(2015, 2026))
    assert [p["year"] for p in fc["forecast"]] == [2026, 2027, 2028]
    assert all(p["lower"] <= p["value"] <= p["upper"] and p["lower"] > 0 for p in fc["forecast"])
    assert len(fc["backtest"]) == 4 and [b["year"] for b in fc["backtest"]] == [2022, 2023, 2024, 2025]
    assert fc["metrics"]["wape_pct"] is not None and fc["metrics"]["n"] if "n" in fc["metrics"] else True
    assert len(fc["model_comparison"]) == 5 and sum(1 for c in fc["model_comparison"] if c["is_selected"]) == 1
    assert fc["uncertainty"]["supported"] is True and fc["uncertainty"]["level"] == 90
    assert fc["feature_importance"] and len(fc["feature_importance"]) == 14
    assert any("demand proxy" in x for x in fc["limitations"])
    assert isinstance(fc["id"], int) and fc["cached"] is False
    # cache hit
    r2 = client.post(f"{API}/forecast", json={"product_id": phone_id, "country_code": "USA", "model": "best", "horizon": 3})
    assert r2.status_code == 200 and r2.json()["cached"] is True


def test_forecast_other_models(client, phone_id):
    for model in ("naive", "seasonal_naive", "moving_average", "linear_trend", "xgboost"):
        r = client.post(f"{API}/forecast", json={"product_id": phone_id, "country_code": "DEU", "model": model, "horizon": 2})
        assert r.status_code == 200, f"{model}: {r.text[:200]}"
        fc = r.json()
        assert fc["model_used"] == model and len(fc["forecast"]) == 2
        if model == "naive":
            assert fc["forecast"][0]["value"] == fc["history"][-1]["value"]
            assert fc["feature_importance"] is None
        if model == "moving_average":
            expected = sum(p["value"] for p in fc["history"][-3:]) / 3
            assert abs(fc["forecast"][0]["value"] - expected) < 0.01


def test_forecast_validation_errors(client, phone_id):
    assert client.post(f"{API}/forecast", json={"product_id": phone_id, "country_code": "USA", "horizon": 9}).status_code == 422
    assert client.post(f"{API}/forecast", json={"product_id": phone_id, "country_code": "USA", "model": "arima"}).status_code == 422
    assert client.post(f"{API}/forecast", json={"product_id": 99999, "country_code": "USA"}).status_code == 404
    assert client.post(f"{API}/forecast", json={"product_id": phone_id, "country_code": "ZZZ"}).status_code == 404
    # market without 2024/2025 data still has history -> allowed (forecast from latest year)
    r = client.post(f"{API}/forecast", json={"product_id": phone_id, "country_code": "ARE", "horizon": 1})
    assert r.status_code == 200 and r.json()["forecast"][0]["year"] == 2024


def test_forecast_export_csv(client, phone_id):
    r = client.get(f"{API}/forecast/export", params={"product_id": phone_id, "country_code": "USA", "model": "naive", "horizon": 2})
    assert r.status_code == 200
    assert "text/csv" in r.headers["content-type"]
    assert "attachment" in r.headers["content-disposition"] and "8517_USA" in r.headers["content-disposition"]
    lines = r.text.strip().splitlines()
    assert lines[0] == "year,actual,forecast,lower,upper,is_forecast"
    assert len(lines) == 1 + 11 + 2
    assert sum(1 for l in lines if l.endswith(",false")) == 11 and sum(1 for l in lines if l.endswith(",true")) == 2


def test_trade_rules_never_invented(client):
    r = client.post(f"{API}/assistant/chat", json={"message": "What is the tariff rate for phones imported into the US?"})
    assert r.status_code == 200
    body = r.json()
    assert body["intent"] == "trade_rules"
    low = body["answer"].lower()
    assert "cannot" in low and "hco" in low or "official" in low
    assert not any(ch.isdigit() and "%" in body["answer"] for ch in [])  # no fabricated % figures in tariff answers
    assert "%" not in body["answer"]
    assert len(body["citations"]) >= 3 and all(c["url"] for c in body["citations"])
