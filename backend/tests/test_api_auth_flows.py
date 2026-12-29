"""Integration tests: auth, projects, competitor/supplier datasets, profitability scenarios, assistant and agents."""

from __future__ import annotations

import uuid

API = "/api/v1"


# ---------------------------------------------------------------------------
# Authentication & profile
# ---------------------------------------------------------------------------
def test_register_login_profile_and_password_change(client):
    email = f"user_{uuid.uuid4().hex[:8]}@example.com"
    r = client.post(f"{API}/auth/register", json={"email": email, "password": "FirstPass123!", "full_name": "New User", "company": "New Co"})
    assert r.status_code == 201
    body = r.json()
    assert body["token_type"] == "bearer" and body["user"]["email"] == email and body["user"]["role"] == "user"
    H = {"Authorization": f"Bearer {body['access_token']}"}
    me = client.get(f"{API}/auth/me", headers=H).json()
    assert me["full_name"] == "New User" and me["company"] == "New Co" and "password" not in me and "password_hash" not in me
    upd = client.patch(f"{API}/auth/me", headers=H, json={"full_name": "Renamed User", "company": "Renamed Co", "locale": "zh"})
    assert upd.status_code == 200 and upd.json()["full_name"] == "Renamed User" and upd.json()["locale"] == "zh"
    # password change requires the current password
    bad = client.patch(f"{API}/auth/me", headers=H, json={"current_password": "wrong", "new_password": "SecondPass123!"})
    assert bad.status_code == 400
    good = client.patch(f"{API}/auth/me", headers=H, json={"current_password": "FirstPass123!", "new_password": "SecondPass123!"})
    assert good.status_code == 200
    assert client.post(f"{API}/auth/login", json={"email": email, "password": "FirstPass123!"}).status_code == 401
    assert client.post(f"{API}/auth/login", json={"email": email, "password": "SecondPass123!"}).status_code == 200
    # duplicate registration and validation
    assert client.post(f"{API}/auth/register", json={"email": email, "password": "AnotherPass123!", "full_name": "Dup"}).status_code == 409
    assert client.post(f"{API}/auth/register", json={"email": "bad-email", "password": "short", "full_name": ""}).status_code == 422


def test_auth_required_endpoints(client):
    for method, path in [("get", "/auth/me"), ("get", "/projects"), ("get", "/competitors"), ("get", "/suppliers"), ("get", "/reports"), ("get", "/profitability/scenarios"), ("get", "/admin/stats")]:
        r = getattr(client, method)(f"{API}{path}")
        assert r.status_code == 401, f"{path} -> {r.status_code}"
    r = client.get(f"{API}/auth/me", headers={"Authorization": "Bearer not.a.token"})
    assert r.status_code == 401
    r = client.get(f"{API}/auth/me", headers={"Authorization": "Basic abc"})
    assert r.status_code == 401


# ---------------------------------------------------------------------------
# Research projects
# ---------------------------------------------------------------------------
def test_projects_crud_and_ownership(client, demo_headers, fresh_user, phone_id):
    r = client.post(f"{API}/projects", headers=demo_headers, json={"name": "Phone Study", "description": "desc", "product_id": phone_id, "market_code": "USA"})
    assert r.status_code == 201
    proj = r.json()
    pid = proj["id"]
    assert proj["name"] == "Phone Study" and proj["market_code"] == "USA"
    listed = client.get(f"{API}/projects", headers=demo_headers).json()
    assert any(p["id"] == pid for p in listed)
    assert client.get(f"{API}/projects/{pid}", headers=demo_headers).status_code == 200
    assert client.patch(f"{API}/projects/{pid}", headers=demo_headers, json={"name": "Phone Study v2", "market_code": "DEU"}).json()["name"] == "Phone Study v2"
    # another user cannot read, modify or delete
    assert client.get(f"{API}/projects/{pid}", headers=fresh_user).status_code == 404
    assert client.patch(f"{API}/projects/{pid}", headers=fresh_user, json={"name": "hack"}).status_code == 404
    assert client.delete(f"{API}/projects/{pid}", headers=fresh_user).status_code == 404
    # validation
    assert client.post(f"{API}/projects", headers=demo_headers, json={"name": "Bad refs", "product_id": 99999}).status_code == 422
    assert client.post(f"{API}/projects", headers=demo_headers, json={"name": "Bad market", "market_code": "ZZZ"}).status_code == 422
    assert client.delete(f"{API}/projects/{pid}", headers=demo_headers).status_code == 204
    assert client.get(f"{API}/projects/{pid}", headers=demo_headers).status_code == 404


# ---------------------------------------------------------------------------
# Competitor datasets
# ---------------------------------------------------------------------------
def test_competitor_crud_import_export_and_isolation(client, demo_headers, fresh_user, phone_id):
    r = client.post(f"{API}/competitors", headers=fresh_user, json={"product_id": phone_id, "name": "Fresh Rival", "marketplace": "Amazon", "price": 199.0, "currency": "USD", "rating": 4.3, "reviews_count": 120, "monthly_sales": 40})
    assert r.status_code == 201, r.text
    comp = r.json()
    cid = comp["id"]
    assert comp["source_type"] == "user_upload" and comp["created_at"].endswith("Z")
    # fresh user sees demo sample rows + own row, but not other users' rows
    rows = client.get(f"{API}/competitors", headers=fresh_user, params={"product_id": phone_id}).json()
    assert sum(1 for x in rows if x["source_type"] == "demo_sample") == 4
    assert any(x["id"] == cid for x in rows)
    demo_ids = {x["id"] for x in rows if x["source_type"] == "demo_sample"}
    # demo user cannot modify/delete fresh user's row and cannot delete demo rows
    assert client.patch(f"{API}/competitors/{cid}", headers=demo_headers, json={"price": 1.0}).status_code == 404
    assert client.delete(f"{API}/competitors/{cid}", headers=demo_headers).status_code == 404
    assert client.delete(f"{API}/competitors/{next(iter(demo_ids))}", headers=fresh_user).status_code == 403
    assert client.patch(f"{API}/competitors/{next(iter(demo_ids))}", headers=fresh_user, json={"price": 1.0}).status_code == 403
    # patch own
    upd = client.patch(f"{API}/competitors/{cid}", headers=fresh_user, json={"price": 189.5, "rating": 4.6})
    assert upd.status_code == 200 and upd.json()["price"] == 189.5 and upd.json()["rating"] == 4.6
    # invalid currency
    assert client.post(f"{API}/competitors", headers=fresh_user, json={"product_id": phone_id, "name": "X", "marketplace": "M", "price": 1, "currency": "ZZZ"}).status_code == 422
    # import CSV: valid + invalid rows
    csv_text = (
        "name,marketplace,price,currency,rating,reviews_count,monthly_sales\n"
        "Imported One,Shopify,250,USD,4.1,80,25\n"
        "Imported Two,eBay,1800,CNY,4.7,500,100\n"
        "Bad Price,Amazon,abc,USD,4,10,\n"
        "Bad Currency,Amazon,10,ZZZ,4,10,\n"
        ",Amazon,10,USD,4,10,\n"
    )
    imp = client.post(f"{API}/competitors/import", headers=fresh_user, params={"product_id": phone_id}, files={"file": ("c.csv", csv_text, "text/csv")})
    assert imp.status_code == 200
    body = imp.json()
    assert body["imported"] == 2 and body["skipped"] == 3 and {e["row"] for e in body["errors"]} == {4, 5, 6}
    # export contains own rows with CSV content type
    exp = client.get(f"{API}/competitors/export", headers=fresh_user, params={"product_id": phone_id})
    assert exp.status_code == 200 and "text/csv" in exp.headers["content-type"]
    assert "Imported One" in exp.text and "Imported Two" in exp.text and "Fresh Rival" in exp.text
    # analyze: demo + own
    an = client.post(f"{API}/competitors/analyze", headers=fresh_user, json={"product_id": phone_id, "target_price": 40.0})
    assert an.status_code == 200
    a = an.json()
    assert a["count"] == 7 and a["currency"] == "USD"
    st = a["stats"]
    assert st["min_price"] <= st["median_price"] <= st["max_price"]
    assert st["converted_records"] == 1  # the CNY record
    assert abs(sum(b["share_pct"] for b in a["price_bands"]) - 100.0) < 0.5
    assert len(a["positioning"]) == 7
    assert all(p["tier"] in ("budget", "mid", "premium") for p in a["positioning"])
    assert any("Price advantage" in o for o in a["opportunities"])
    assert any("demo sample" in o.lower() for o in a["opportunities"])
    assert any("demo" in e["value"].lower() or "demo" in e["label"].lower() for e in a["evidence"])
    assert "demo" in a["disclaimer"].lower()
    # analyze excluding demo: only the 3 own rows
    an2 = client.post(f"{API}/competitors/analyze", headers=fresh_user, json={"product_id": phone_id, "include_demo": False}).json()
    assert an2["count"] == 3 and all(p["source_type"] == "user_upload" for p in an2["positioning"])
    # no usable records -> empty analysis with explanatory disclaimer
    an3 = client.post(f"{API}/competitors/analyze", headers=fresh_user, json={"product_id": 2, "include_demo": False})
    assert an3.status_code == 200 and an3.json()["count"] == 0 and an3.json()["disclaimer"] and an3.json()["opportunities"] == []
    # cleanup: delete every own row so the shared fresh_user fixture stays record-free for later tests
    for x in client.get(f"{API}/competitors", headers=fresh_user, params={"product_id": phone_id}).json():
        if x["source_type"] == "user_upload":
            assert client.delete(f"{API}/competitors/{x['id']}", headers=fresh_user).status_code == 204
    remaining = client.get(f"{API}/competitors", headers=fresh_user, params={"product_id": phone_id}).json()
    assert remaining and all(x["source_type"] == "demo_sample" for x in remaining)


# ---------------------------------------------------------------------------
# Supplier datasets
# ---------------------------------------------------------------------------
def test_supplier_crud_import_evaluate(client, fresh_user, phone_id):
    r = client.post(f"{API}/suppliers", headers=fresh_user, json={"product_id": phone_id, "name": "Own Supplier Ltd", "country_code": "CHN", "price_per_unit": 100.0, "currency": "CNY", "lead_time_days": 15, "on_time_rate_pct": 95.0, "defect_rate_pct": 1.0, "verification_status": "document_verified", "verified_source": "Audit report 2026"})
    assert r.status_code == 201, r.text
    sup = r.json()
    sid = sup["id"]
    assert sup["verification_status"] == "document_verified"
    rows = client.get(f"{API}/suppliers", headers=fresh_user, params={"product_id": phone_id}).json()
    assert sum(1 for x in rows if x["verification_status"] == "demo_sample") == 4 and any(x["id"] == sid for x in rows)
    demo_id = next(x["id"] for x in rows if x["verification_status"] == "demo_sample")
    assert client.delete(f"{API}/suppliers/{demo_id}", headers=fresh_user).status_code == 403
    assert client.patch(f"{API}/suppliers/{sid}", headers=fresh_user, json={"lead_time_days": 12}).json()["lead_time_days"] == 12
    csv_text = (
        "name,price_per_unit,currency,lead_time_days,on_time_rate_pct,defect_rate_pct,country_code\n"
        "Imported Supplier A,15,USD,20,90,2,CHN\n"
        "Imported Supplier B,80,CNY,10,98,0.5,CHN\n"
        "Broken Supplier,-5,USD,10,90,1,\n"
        "Bad Country,10,USD,10,90,1,ZZZ\n"
    )
    imp = client.post(f"{API}/suppliers/import", headers=fresh_user, params={"product_id": phone_id}, files={"file": ("s.csv", csv_text, "text/csv")}).json()
    assert imp["imported"] == 2 and imp["skipped"] == 2
    exp = client.get(f"{API}/suppliers/export", headers=fresh_user, params={"product_id": phone_id})
    assert "Own Supplier Ltd" in exp.text and "Imported Supplier A" in exp.text
    # evaluate with price-only weights: cheapest USD-equivalent supplier must rank first
    ev = client.post(f"{API}/suppliers/evaluate", headers=fresh_user, json={"product_id": phone_id, "weights": {"price": 1, "delivery": 0, "reliability": 0, "quality": 0}, "include_demo": False}).json()
    assert len(ev["results"]) == 3
    assert ev["results"][0]["components"]["price"]["normalized"] == 100.0
    by_name = {x["name"]: x for x in ev["results"]}
    assert "unverified_supplier" not in by_name["Own Supplier Ltd"]["flags"]
    assert "unverified_supplier" in by_name["Imported Supplier A"]["flags"]
    assert ev["weights"]["price"] == 1.0
    # demo only (fresh user excluded own rows via ids): call with own single id
    demo = client.post(f"{API}/suppliers/evaluate", headers=fresh_user, json={"product_id": phone_id, "supplier_ids": [sid]}).json()
    assert len(demo["results"]) == 1 and demo["results"][0]["supplier_id"] == sid
    # demo evaluation includes demo flags and clear disclaimer
    all_ev = client.post(f"{API}/suppliers/evaluate", headers=fresh_user, json={"product_id": phone_id, "weights": {"price": 0.25, "delivery": 0.25, "reliability": 0.25, "quality": 0.25}}).json()
    assert any("demo_sample" in x["flags"] for x in all_ev["results"]) and "demo sample" in all_ev["disclaimer"].lower()
    # cleanup: delete every own supplier row so the shared fresh_user fixture stays record-free for later tests
    for x in client.get(f"{API}/suppliers", headers=fresh_user, params={"product_id": phone_id}).json():
        if x["verification_status"] != "demo_sample":
            assert client.delete(f"{API}/suppliers/{x['id']}", headers=fresh_user).status_code == 204
    remaining_sup = client.get(f"{API}/suppliers", headers=fresh_user, params={"product_id": phone_id}).json()
    assert remaining_sup and all(x["verification_status"] == "demo_sample" for x in remaining_sup)


# ---------------------------------------------------------------------------
# Profitability API
# ---------------------------------------------------------------------------
def test_profitability_public_and_saved_scenarios(client, demo_headers, fresh_user):
    payload = {"unit_cost": 100, "currency": "USD", "exchange_rate": 0.15, "selling_price": 40, "freight_per_unit": 3, "duty_rate_pct": 10, "platform_fee_pct": 10, "payment_fee_pct": 2, "marketing_per_unit": 2, "other_per_unit": 1, "units_per_month": 200}
    r = client.post(f"{API}/profitability/calculate", json=payload)
    assert r.status_code == 200
    res = r.json()
    assert res["per_unit"]["profit"] == 12.7 and res["saving_id"] is None
    assert client.post(f"{API}/profitability/calculate", json={**payload, "selling_price": -1}).status_code == 422
    assert client.post(f"{API}/profitability/calculate", json={**payload, "currency": "ZZZ"}).status_code == 400
    # public compare
    cmp_ = client.post(f"{API}/profitability/compare", json={"scenarios": [{"name": "A", **payload}, {"name": "B", **{**payload, "selling_price": 50}}]}).json()
    assert cmp_["best_scenario"] == "B" and len(cmp_["scenarios"]) == 2
    assert client.post(f"{API}/profitability/compare", json={"scenarios": [{"name": "A", **payload}]}).status_code == 422
    # save with calculate(save=true) when authenticated
    saved = client.post(f"{API}/profitability/calculate", headers=demo_headers, json={**payload, "save": True, "scenario_name": "API Base"})
    assert saved.status_code == 200 and isinstance(saved.json()["saving_id"], int)
    saving_id = saved.json()["saving_id"]
    # unauthenticated save flag is ignored
    anon = client.post(f"{API}/profitability/calculate", json={**payload, "save": True})
    assert anon.json()["saving_id"] is None
    # dedicated save / list / delete
    r = client.post(f"{API}/profitability/scenarios", headers=fresh_user, json={"name": "Fresh Scenario", "inputs": payload})
    assert r.status_code == 201
    scen = r.json()
    assert scen["name"] == "Fresh Scenario" and scen["outputs"]["per_unit"]["profit"] == 12.7
    listed = client.get(f"{API}/profitability/scenarios", headers=fresh_user).json()
    assert len(listed) == 1 and listed[0]["id"] == scen["id"]
    assert client.delete(f"{API}/profitability/scenarios/{scen['id']}", headers=demo_headers).status_code == 404
    assert client.delete(f"{API}/profitability/scenarios/{scen['id']}", headers=fresh_user).status_code == 204
    assert client.delete(f"{API}/profitability/scenarios/{saving_id}", headers=demo_headers).status_code == 204


# ---------------------------------------------------------------------------
# Marketing & assistant & agents
# ---------------------------------------------------------------------------
def test_marketing_api_languages(client, phone_id):
    for lang in ("en", "zh", "es", "fr", "de", "ar"):
        r = client.post(f"{API}/marketing/generate", json={"product_id": phone_id, "market_country_code": "DEU", "language": lang, "channel": "search", "tone": "friendly", "features": ["USB-C", "Fast charging"]})
        assert r.status_code == 200
        body = r.json()
        assert body["language"] == lang and body["mode"] == "offline" and body["model"] is None
        assert body["market"]["code"] == "DEU" and body["listing"]["title"]
        assert body["sources"] and "Draft marketing copy" in body["disclaimer"]
    assert client.post(f"{API}/marketing/generate", json={"product_id": phone_id, "market_country_code": "ZZZ"}).status_code == 404
    assert client.post(f"{API}/marketing/generate", json={"product_id": phone_id, "market_country_code": "USA", "language": "xx"}).status_code == 422


def test_assistant_intents_and_grounding(client, phone_id):
    cases = [
        ("Which markets are best for HS 8517?", "market"),
        ("Forecast demand for telephones in the United States", "forecast"),
        ("cost 100 yuan, selling price 40 USD, shipping 3, duty 10%, platform fee 10%", "profitability"),
        ("Which product has the highest opportunity score?", "products"),
        ("What is the HS code for bicycles?", "hs_code"),
        ("What are the tariffs for phones in the US?", "trade_rules"),
        ("hello", "help"),
    ]
    for q, expected_intent in cases:
        r = client.post(f"{API}/assistant/chat", json={"message": q})
        assert r.status_code == 200, q
        a = r.json()
        assert a["intent"] == expected_intent, f"{q} -> {a['intent']}"
        assert a["mode"] == "offline" and len(a["answer"]) > 40
        assert isinstance(a["citations"], list) and isinstance(a["evidence"], list) and a["suggestions"]
    profit = client.post(f"{API}/assistant/chat", json={"message": "cost 100 yuan, selling price 40 USD, shipping 3, duty 10%, platform fee 10%"}).json()
    assert "profit per unit" in profit["answer"].lower() and "margin" in profit["answer"].lower() and len(profit["evidence"]) >= 5
    rules = client.post(f"{API}/assistant/chat", json={"message": "What are the tariffs for phones in the US?"}).json()
    assert "cannot" in rules["answer"].lower() and "%" not in rules["answer"]
    market = client.post(f"{API}/assistant/chat", json={"message": "Which markets are best for HS 8517?"}).json()
    assert "Saudi Arabia" in market["answer"] and len(market["citations"]) == 3
    zh = client.post(f"{API}/assistant/chat", json={"message": "哪个产品的机会评分最高？"}).json()
    assert zh["intent"] == "products" and "HS" in zh["answer"]
    assert client.post(f"{API}/assistant/chat", json={"message": ""}).status_code == 422


def test_agents_catalog_run_and_executions(client, demo_headers, fresh_user, phone_id):
    catalog = client.get(f"{API}/agents").json()
    assert len(catalog) == 9
    keys = {a["key"] for a in catalog}
    assert keys == {"orchestrator", "product_discovery", "market_intelligence", "demand_forecasting", "competitor_analysis", "supplier_evaluation", "profitability_analysis", "localized_marketing", "trade_intelligence"}
    assert all(a["status"] == "ready" and a["inputs"] and a["outputs"] and a["description"] for a in catalog)
    runs = [
        ("product_discovery", {"limit": 3}, None),
        ("market_intelligence", {"product_id": phone_id, "country_codes": ["USA", "DEU"]}, None),
        ("demand_forecasting", {"product_id": phone_id, "country_code": "USA", "horizon": 2}, None),
        ("trade_intelligence", {"product_id": phone_id, "country_code": "USA"}, None),
        ("profitability_analysis", {"unit_cost": 100, "selling_price": 40, "exchange_rate": 0.15}, None),
        ("localized_marketing", {"product_id": phone_id, "market_country_code": "USA", "language": "en"}, None),
        ("competitor_analysis", {"product_id": phone_id}, demo_headers),
        ("supplier_evaluation", {"product_id": phone_id}, demo_headers),
    ]
    for key, inp, headers in runs:
        r = client.post(f"{API}/agents/run", json={"agent_key": key, "input": inp}, headers=headers or {})
        assert r.status_code == 200, f"{key}: {r.text[:200]}"
        body = r.json()
        assert body["agent_key"] == key and body["status"] == "completed" and isinstance(body["elapsed_ms"], int)
        assert body["output"] and body["sources"]
    # dataset agents require auth
    assert client.post(f"{API}/agents/run", json={"agent_key": "competitor_analysis", "input": {"product_id": phone_id}}).status_code == 401
    assert client.post(f"{API}/agents/run", json={"agent_key": "supplier_evaluation", "input": {"product_id": phone_id}}).status_code == 401
    assert client.post(f"{API}/agents/run", json={"agent_key": "orchestrator", "input": {}}).status_code == 422
    assert client.post(f"{API}/agents/run", json={"agent_key": "nope", "input": {}}).status_code == 422
    assert client.post(f"{API}/agents/run", json={"agent_key": "demand_forecasting", "input": {"product_id": 99999, "country_code": "USA"}}).status_code == 404
    execs = client.get(f"{API}/agents/executions", params={"limit": 50}).json()
    assert len(execs) >= 8 and {"agent_key", "status", "summary", "duration_ms", "created_at"} <= set(execs[0])
    filtered = client.get(f"{API}/agents/executions", params={"agent_key": "market_intelligence"}).json()
    assert all(e["agent_key"] == "market_intelligence" for e in filtered) and filtered
    # a domain failure inside an agent is isolated, returned as an HTTP error and logged as a failed execution
    before = len(client.get(f"{API}/agents/executions", params={"agent_key": "demand_forecasting", "limit": 100}).json())
    bad = client.post(f"{API}/agents/run", json={"agent_key": "demand_forecasting", "input": {"product_id": 99999, "country_code": "USA"}})
    assert bad.status_code == 404
    after = client.get(f"{API}/agents/executions", params={"agent_key": "demand_forecasting", "limit": 100}).json()
    assert len(after) == before + 1 and after[0]["status"] == "failed" and after[0]["error"]
