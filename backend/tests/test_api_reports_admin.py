"""Integration tests: central orchestrator reports, PDF export, ownership and administration."""

from __future__ import annotations

API = "/api/v1"

PRICING = {
    "unit_cost": 420, "currency": "USD", "selling_price": 129, "freight_per_unit": 6.5, "duty_rate_pct": 0,
    "platform_fee_pct": 12, "payment_fee_pct": 2.9, "marketing_per_unit": 9, "other_per_unit": 2, "units_per_month": 500,
}

AGENT_KEYS = [
    "product_discovery", "market_intelligence", "demand_forecasting", "trade_intelligence",
    "competitor_analysis", "supplier_evaluation", "profitability_analysis", "localized_marketing", "orchestrator",
]


def _report_request(phone_id: int, **overrides) -> dict:
    body = {
        "product_id": phone_id,
        "country_codes": ["USA", "DEU", "JPN", "SAU", "BRA"],
        "pricing": PRICING,
        "marketing": {"language": "en", "features": ["Noise cancelling", "40h battery"]},
        "research_question": "Which market should we prioritize and why?",
        "include_demo_data": True,
    }
    body.update(overrides)
    return body


def test_anonymous_full_report(client, phone_id):
    r = client.post(f"{API}/agents/report", json=_report_request(phone_id))
    assert r.status_code == 200, r.text[:500]
    rep = r.json()
    assert rep["id"] is None and rep["status"] == "completed"
    assert rep["title"].startswith("Telephones & Network Equipment (8517)")
    top = rep["market_analysis"]["results"][0]
    assert rep["target_market"]["code"] == top["country_code"]  # default target market = rank-1 market
    assert rep["product"]["hs_code"] == "8517"
    # agent runs: orchestrator + eight agents, all completed, with timings
    assert [x["agent_key"] for x in rep["agent_runs"]] == AGENT_KEYS
    assert all(x["status"] == "completed" and x["duration_ms"] >= 0 and x["summary"] for x in rep["agent_runs"])
    assert all(x["data_sources"] for x in rep["agent_runs"] if x["agent_key"] != "orchestrator")
    # sections
    ma = rep["market_analysis"]
    assert {x["country_code"] for x in ma["results"]} == {"USA", "DEU", "JPN", "SAU", "BRA"}
    assert [x["rank"] for x in ma["results"]] == [1, 2, 3, 4, 5]
    assert rep["forecast"]["model_used"] == "xgboost" and rep["forecast"]["country"]["code"] == top["country_code"]
    assert rep["trade_intelligence"]["hs_mapping"]["hs_code"] == "8517" and rep["trade_intelligence"]["top_importers"]
    assert rep["competitors"]["count"] == 4 and all(p["source_type"] == "demo_sample" for p in rep["competitors"]["positioning"])
    assert len(rep["suppliers"]["results"]) == 4 and rep["suppliers"]["results"][0]["rank"] == 1
    assert rep["profitability"]["per_unit"]["profit"] > 0 and rep["profitability"]["per_unit"]["profit_margin_pct"] == 22.82
    assert rep["marketing"]["language"] == "en" and rep["marketing"]["mode"] == "offline"
    assert rep["research_assistant"]["question"] and rep["research_assistant"]["answer"] and rep["research_assistant"]["citations"]
    # executive summary, recommendations, assumptions, limitations, sources
    assert len(rep["executive_summary"]) >= 5 and top["country_name"] in rep["executive_summary"][0]
    prios = [x["priority"] for x in rep["recommendations"]]
    assert prios == sorted(prios, key=lambda p: {"high": 0, "medium": 1, "low": 2}[p])
    assert len(rep["recommendations"]) >= 6
    assert rep["recommendations"][0]["title"] == f"Prioritize {top['country_name']} as the lead market"
    assert all(x["detail"] and x["basis"] for x in rep["recommendations"])
    assert any("proxy" in x.lower() for x in rep["limitations"])
    assert any("Demo sample" in a for a in rep["assumptions"])
    assert any("Tariff rates" in x or "tariff" in x.lower() for x in rep["limitations"])
    src_names = " ".join(s["name"] for s in rep["data_sources"]).lower()
    assert "comtrade" in src_names and "world bank" in src_names and "exchange" in src_names


def test_report_without_pricing_and_without_demo_for_new_user(client, phone_id):
    import uuid

    email = f"report_{uuid.uuid4().hex[:8]}@example.com"
    reg = client.post(f"{API}/auth/register", json={"email": email, "password": "ReportPass123!", "full_name": "Report User"})
    assert reg.status_code == 201
    fresh_user = {"Authorization": f"Bearer {reg.json()['access_token']}"}
    r = client.post(
        f"{API}/agents/report", headers=fresh_user,
        json={"product_id": phone_id, "country_codes": ["USA", "DEU"], "include_demo_data": False},
    )
    assert r.status_code == 200
    rep = r.json()
    assert rep["id"] is not None
    assert rep["profitability"]["status"] == "not_provided"
    assert rep["competitors"]["status"] == "no_data"
    assert rep["suppliers"]["status"] == "no_data"
    assert rep["research_assistant"] is None
    runs = {x["agent_key"]: x["status"] for x in rep["agent_runs"]}
    assert runs["profitability_analysis"] == "skipped"
    assert runs["demand_forecasting"] == "completed" and runs["localized_marketing"] == "completed"
    assert any("not provided" in b.lower() or "not assessed" in b.lower() for b in rep["executive_summary"])
    assert any("Complete the business case" in x["title"] for x in rep["recommendations"])
    # cleanup saved report
    assert client.delete(f"{API}/reports/{rep['id']}", headers=fresh_user).status_code == 204


def test_report_agent_failure_is_isolated(client, phone_id):
    # ARE and VNM are excluded from scoring; requesting an unknown target market makes market_intelligence fail
    r = client.post(f"{API}/agents/report", json={"product_id": phone_id, "target_market": "XXX", "include_demo_data": False})
    assert r.status_code == 200
    rep = r.json()
    assert rep["status"] == "partial" and rep["id"] is None
    runs = {x["agent_key"]: x for x in rep["agent_runs"]}
    assert runs["market_intelligence"]["status"] == "failed" and runs["market_intelligence"]["error"]
    assert runs["demand_forecasting"]["status"] == "skipped" and runs["localized_marketing"]["status"] == "skipped"
    assert runs["product_discovery"]["status"] == "completed" and runs["trade_intelligence"]["status"] == "completed"
    assert rep["market_analysis"]["results"] == []


def test_report_validation(client, phone_id):
    assert client.post(f"{API}/agents/report", json={}).status_code == 422
    assert client.post(f"{API}/agents/report", json={"product_id": 99999}).status_code == 404
    assert client.post(f"{API}/agents/report", json={"product_id": phone_id, "forecast_horizon": 9}).status_code == 422
    # optional auth: an invalid token falls back to an anonymous (unsaved) report preview
    anon = client.post(f"{API}/agents/report", headers={"Authorization": "Bearer invalid"}, json={"product_id": phone_id})
    assert anon.status_code == 200 and anon.json()["id"] is None


def test_saved_report_lifecycle_ownership_pdf_and_admin_access(client, phone_id, demo_headers, fresh_user, admin_headers):
    r = client.post(f"{API}/agents/report", headers=demo_headers, json=_report_request(phone_id, marketing={"language": "zh", "features": ["AI 降噪", "长续航"]}))
    assert r.status_code == 200
    rep = r.json()
    rid = rep["id"]
    assert isinstance(rid, int)
    assert rep["marketing"]["language"] == "zh" and rep["marketing"]["mode"] == "offline"
    top_code = rep["target_market"]["code"]
    # list contains the saved report
    listed = client.get(f"{API}/reports", headers=demo_headers).json()
    mine = next(x for x in listed if x["id"] == rid)
    assert mine["product_name"] == "Telephones & Network Equipment" and mine["market_code"] == top_code and mine["status"] == "completed"
    # fetch full json
    full = client.get(f"{API}/reports/{rid}", headers=demo_headers).json()
    assert full["id"] == rid and full["title"] == rep["title"] and len(full["agent_runs"]) == 9
    # PDF export
    pdf = client.get(f"{API}/reports/{rid}/pdf", headers=demo_headers)
    assert pdf.status_code == 200 and pdf.headers["content-type"].startswith("application/pdf")
    assert pdf.content[:5] == b"%PDF-" and len(pdf.content) > 20000
    assert f"GlobalPilot_Report_{rid}.pdf" in pdf.headers["content-disposition"]
    # other users cannot read, download or delete; admin can
    assert client.get(f"{API}/reports/{rid}", headers=fresh_user).status_code == 404
    assert client.get(f"{API}/reports/{rid}/pdf", headers=fresh_user).status_code == 404
    assert client.delete(f"{API}/reports/{rid}", headers=fresh_user).status_code == 404
    assert client.get(f"{API}/reports/{rid}", headers=admin_headers).status_code == 200
    assert client.get(f"{API}/reports/{rid}/pdf", headers=admin_headers).status_code == 200
    # owner deletes
    assert client.delete(f"{API}/reports/{rid}", headers=demo_headers).status_code == 204
    assert client.get(f"{API}/reports/{rid}", headers=demo_headers).status_code == 404


# ---------------------------------------------------------------------------
# Administration
# ---------------------------------------------------------------------------
def test_admin_access_control(client, demo_headers):
    assert client.get(f"{API}/admin/stats").status_code == 401
    for path in ("/admin/stats", "/admin/data-sources", "/admin/users", "/admin/config"):
        assert client.get(f"{API}{path}", headers=demo_headers).status_code == 403
    assert client.patch(f"{API}/admin/settings", headers=demo_headers, json={"llm_temperature": 0.5}).status_code == 403
    assert client.post(f"{API}/admin/data-sources/fx/refresh", headers=demo_headers).status_code == 403


def test_admin_stats_sources_config_and_settings(client, admin_headers):
    stats = client.get(f"{API}/admin/stats", headers=admin_headers).json()
    assert stats["products"] == 20 and stats["countries"] == 40 and stats["trade_observations"] == 8720
    assert stats["admins"] == 1 and stats["data_sources"] == 3 and stats["users"] >= 2
    sources = client.get(f"{API}/admin/data-sources", headers=admin_headers).json()
    assert {s["key"] for s in sources} == {"comtrade", "worldbank", "fx"}
    ct = next(s for s in sources if s["key"] == "comtrade")
    assert ct["status"] == "ready" and ct["record_count"] == 8720 and ct["last_refreshed_at"] and ct["license"]
    assert next(s for s in sources if s["key"] == "fx")["record_count"] == 32
    cfg = client.get(f"{API}/admin/config", headers=admin_headers).json()
    assert cfg["app_name"] == "GlobalPilot AI" and cfg["demo_mode"] is True
    assert cfg["llm"]["configured"] is False and cfg["llm"]["provider"] == "deepseek"
    assert "api_key" not in cfg["llm"] and "deepseek_api_key" not in str(cfg["llm"]).lower()
    assert "sk-" not in str(cfg).lower()
    assert len(cfg["model_artifacts"]) == 3 and any(m["name"] == "xgboost_full" for m in cfg["model_artifacts"])
    assert any(s["key"] == "llm_temperature" and s["editable"] for s in cfg["settings"])
    # patch settings and restore
    r = client.patch(f"{API}/admin/settings", headers=admin_headers, json={"llm_temperature": 0.55, "llm_model": "deepseek-chat-test"})
    assert r.status_code == 200 and r.json()["llm"]["temperature"] == 0.55 and r.json()["llm"]["model"] == "deepseek-chat-test"
    r = client.patch(f"{API}/admin/settings", headers=admin_headers, json={"llm_temperature": 0.3, "llm_model": ""})
    assert r.json()["llm"]["temperature"] == 0.3 and r.json()["llm"]["model"] == "deepseek-chat"
    assert client.patch(f"{API}/admin/settings", headers=admin_headers, json={"llm_temperature": 5}).status_code == 422
    # invalid agent temperature does not enable LLM without a key
    r = client.patch(f"{API}/admin/settings", headers=admin_headers, json={"llm_enabled": True})
    assert r.json()["llm"]["configured"] is False and r.json()["demo_mode"] is True


def test_admin_users_management(client, admin_headers, demo_headers):
    users = client.get(f"{API}/admin/users", headers=admin_headers).json()
    assert users["total"] >= 2 and all("password_hash" not in u for u in users["items"])
    admin_row = next(u for u in users["items"] if u["role"] == "admin")
    assert client.patch(f"{API}/admin/users/{admin_row['id']}", headers=admin_headers, json={"is_active": False}).status_code == 400
    assert client.patch(f"{API}/admin/users/{admin_row['id']}", headers=admin_headers, json={"role": "user"}).status_code == 400
    demo_row = next(u for u in users["items"] if u["email"] == "demo@globalpilot.ai")
    assert client.patch(f"{API}/admin/users/{demo_row['id']}", headers=admin_headers, json={"role": "admin"}).json()["role"] == "admin"
    assert client.patch(f"{API}/admin/users/{demo_row['id']}", headers=admin_headers, json={"role": "user"}).json()["role"] == "user"
    # deactivate -> existing token rejected; login rejected; reactivate
    assert client.patch(f"{API}/admin/users/{demo_row['id']}", headers=admin_headers, json={"is_active": False}).json()["is_active"] is False
    assert client.get(f"{API}/auth/me", headers=demo_headers).status_code == 403
    assert client.post(f"{API}/auth/login", json={"email": "demo@globalpilot.ai", "password": "Demo1234!"}).status_code == 403
    assert client.patch(f"{API}/admin/users/{demo_row['id']}", headers=admin_headers, json={"is_active": True}).json()["is_active"] is True
    assert client.get(f"{API}/auth/me", headers=demo_headers).status_code == 200
    assert client.patch(f"{API}/admin/users/99999", headers=admin_headers, json={"is_active": True}).status_code == 404


def test_admin_fx_upsert_logic(db):
    """Exercises the real FX upsert used by the admin refresh endpoint (without network)."""
    from app.api.v1.admin import _upsert_fx_rows
    from app.models import FxRate

    rows = [
        {"quote_currency": "USD", "rate": 1.0, "rate_date": "2026-12-28", "source": "test"},
        {"quote_currency": "CNY", "rate": 6.68, "rate_date": "2026-12-28", "source": "test"},
        {"quote_currency": "ZZZ", "rate": 2.5, "rate_date": "2026-12-28", "source": "test"},
    ]
    assert _upsert_fx_rows(db, rows) == 3
    cny = db.query(FxRate).filter_by(base_currency="USD", quote_currency="CNY").one()
    assert abs(cny.rate - 6.68) < 1e-9 and cny.source == "test" and cny.retrieved_at is not None
    # running again updates in place (no duplicates)
    rows[1]["rate"] = 6.70
    assert _upsert_fx_rows(db, rows) == 3
    db.refresh(cny)
    assert abs(cny.rate - 6.70) < 1e-9
    # restore the seeded values so later tests see the original snapshot
    from scripts.data import build_dataset

    restored, _ = build_dataset.build_fx()
    _upsert_fx_rows(db, restored)
    zzz = db.query(FxRate).filter_by(base_currency="USD", quote_currency="ZZZ").first()
    assert zzz is not None  # cleanup synthetic row
    db.delete(zzz)
    db.commit()


def test_admin_data_source_refresh_paths(client, admin_headers, monkeypatch):
    import app.api.v1.admin as admin_module

    assert client.post(f"{API}/admin/data-sources/unknown/refresh", headers=admin_headers).status_code == 404
    # worldbank + fx refresh with the network calls stubbed out (logic of DB update + source registry is exercised)
    monkeypatch.setattr(admin_module, "_refresh_worldbank", lambda db: 5669)
    monkeypatch.setattr(admin_module, "_refresh_fx", lambda db: 32)
    r = client.post(f"{API}/admin/data-sources/worldbank/refresh", headers=admin_headers)
    assert r.status_code == 200 and r.json()["rows_updated"] == 5669 and r.json()["source"]["status"] == "ready"
    r = client.post(f"{API}/admin/data-sources/fx/refresh", headers=admin_headers)
    assert r.status_code == 200 and r.json()["rows_updated"] == 32 and r.json()["source"]["status"] == "ready"

    # comtrade refresh runs in a background task; stub the worker to update the registry
    def fake_worker(source_id: int):
        from app.db.session import SessionLocal
        from app.models import DataSource

        s = SessionLocal()
        try:
            src = s.get(DataSource, source_id)
            src.status = "ready"
            src.record_count = 8720
            s.commit()
        finally:
            s.close()

    monkeypatch.setattr(admin_module, "_comtrade_background", fake_worker)
    r = client.post(f"{API}/admin/data-sources/comtrade/refresh", headers=admin_headers)
    assert r.status_code == 200 and "background" in r.json()["message"].lower()
    sources = {s["key"]: s for s in client.get(f"{API}/admin/data-sources", headers=admin_headers).json()}
    assert sources["comtrade"]["status"] == "ready"

    # upstream failure -> 502 and source marked error, then restored
    def boom(db):
        raise RuntimeError("upstream unavailable")

    monkeypatch.setattr(admin_module, "_refresh_fx", boom)
    r = client.post(f"{API}/admin/data-sources/fx/refresh", headers=admin_headers)
    assert r.status_code == 502
    sources = {s["key"]: s for s in client.get(f"{API}/admin/data-sources", headers=admin_headers).json()}
    assert sources["fx"]["status"] == "error"
    monkeypatch.setattr(admin_module, "_refresh_fx", lambda db: 32)
    assert client.post(f"{API}/admin/data-sources/fx/refresh", headers=admin_headers).status_code == 200
