"""Tests for the optional OpenAI-compatible LLM client (mocked HTTP), caching and offline fallback."""

from __future__ import annotations

import json

import pytest
from sqlalchemy import delete

from app.core.config import settings
from app.models import AiCache, Country, Product
from app.services import assistant, llm, marketing

API = "/api/v1"


class _FakeResponse:
    def __init__(self, content: str, model: str = "deepseek-chat"):
        self._body = {"model": model, "choices": [{"message": {"content": content}}]}

    def raise_for_status(self):
        return None

    def json(self):
        return self._body


class _FakeClient:
    calls: list[dict] = []
    mode: str = "ok"
    content: str = "{}"

    def __init__(self, timeout=None):
        self.timeout = timeout

    def __enter__(self):
        return self

    def __exit__(self, *args):
        return False

    def post(self, url, headers=None, json=None):
        _FakeClient.calls.append({"url": url, "headers": headers, "json": json})
        if _FakeClient.mode == "error":
            raise RuntimeError("network down")
        return _FakeResponse(_FakeClient.content)


@pytest.fixture()
def fake_llm(db, monkeypatch):
    _FakeClient.calls = []
    _FakeClient.mode = "ok"
    _FakeClient.content = "{}"
    monkeypatch.setattr(settings, "deepseek_api_key", "test-key-not-real")
    monkeypatch.setattr(settings, "deepseek_base_url", "https://llm.example.test")
    monkeypatch.setattr(settings, "llm_enabled", True)
    monkeypatch.setattr(llm.httpx, "Client", _FakeClient)
    db.execute(delete(AiCache))
    db.commit()
    yield _FakeClient
    db.execute(delete(AiCache))
    db.commit()


def test_llm_config_and_availability(db, fake_llm):
    cfg = llm.runtime_llm_config(db)
    assert cfg["configured"] is True and cfg["enabled"] is True and cfg["available"] is True
    assert cfg["base_url"] == "https://llm.example.test"
    assert llm.llm_available(db, "auto") is True
    assert llm.llm_available(db, False) is False  # use_llm=False always disables


def test_chat_json_parses_and_caches(db, fake_llm):
    fake_llm.content = 'Here is the JSON: {"answer": "Grounded answer", "score": 1}'
    first = llm.chat_json(db, kind="test_chat", system_prompt="sys", user_prompt="user")
    assert first is not None and first["data"] == {"answer": "Grounded answer", "score": 1}
    assert first["cached"] is False and len(fake_llm.calls) == 1
    assert fake_llm.calls[0]["url"] == "https://llm.example.test/chat/completions"
    assert fake_llm.calls[0]["headers"]["Authorization"] == "Bearer test-key-not-real"
    assert fake_llm.calls[0]["json"]["model"] == settings.deepseek_model
    second = llm.chat_json(db, kind="test_chat", system_prompt="sys", user_prompt="user")
    assert second is not None and second["cached"] is True and len(fake_llm.calls) == 1


def test_chat_json_returns_none_on_error_or_invalid_json(db, fake_llm):
    fake_llm.mode = "error"
    assert llm.chat_json(db, kind="test_err", system_prompt="s", user_prompt="u") is None
    fake_llm.mode = "ok"
    fake_llm.content = "not json at all"
    assert llm.chat_json(db, kind="test_bad", system_prompt="s", user_prompt="u") is None


def test_marketing_uses_llm_when_configured_and_sanitizes(db, phone_id, fake_llm):
    product = db.get(Product, phone_id)
    market = db.get(Country, "USA")
    fake_llm.content = json.dumps(
        {
            "title": "LLM Title for Telephones",
            "bullet_points": ["Point one", "Point two"],
            "description": "LLM description text.",
            "seo_keywords": ["kw1", "kw2", "kw3"],
            "ad_headlines": ["Headline A"],
            "ad_descriptions": ["Ad desc A"],
            "campaign_ideas": [{"name": "Idea 1", "channel": "search", "objective": "Traffic", "concept": "Concept 1", "unexpected": "dropped"}],
            "local_notes": ["note"],
            "malicious_extra_key": "should be ignored",
        }
    )
    res = marketing.generate_marketing(db, product, market, language="en", use_llm="auto")
    assert res["mode"] == "llm" and res["model"] == "deepseek-chat"
    assert res["listing"]["title"] == "LLM Title for Telephones"
    assert "malicious_extra_key" not in res["listing"]
    assert "unexpected" not in res["listing"]["campaign_ideas"][0]
    # provided LLM lists are used (shape sanitized) ...
    assert res["listing"]["bullet_points"] == ["Point one", "Point two"]
    assert res["listing"]["ad_headlines"] == ["Headline A"]
    assert len(res["listing"]["campaign_ideas"]) == 1
    # ... while fields omitted by the LLM keep the complete deterministic offline fallback
    assert len(res["listing"]["hashtags"]) == 8
    assert any("LLM enhancement" in s["name"] for s in res["sources"])
    calls_after_first = len(fake_llm.calls)
    res2 = marketing.generate_marketing(db, product, market, language="en", use_llm="auto")
    assert res2["mode"] == "llm" and len(fake_llm.calls) == calls_after_first  # cached
    # use_llm=False never calls the LLM
    res3 = marketing.generate_marketing(db, product, market, language="en", use_llm=False)
    assert res3["mode"] == "offline" and len(fake_llm.calls) == calls_after_first


def test_marketing_falls_back_to_offline_on_llm_failure(db, phone_id, fake_llm):
    fake_llm.mode = "error"
    res = marketing.generate_marketing(db, db.get(Product, phone_id), db.get(Country, "USA"), language="zh", use_llm="auto")
    assert res["mode"] == "offline" and res["model"] is None
    assert "unavailable or returned an invalid response" in res["disclaimer"]
    assert res["listing"]["title"]


def test_assistant_llm_mode_and_offline_fallback(db, phone_id, fake_llm):
    fake_llm.content = json.dumps({"answer": "Rewritten grounded answer about HS 8517."})
    res = assistant.research_chat(db, "Which markets are best for HS 8517?", use_llm="auto")
    assert res["mode"] == "llm" and res["answer"] == "Rewritten grounded answer about HS 8517."
    assert res["citations"] and res["evidence"]  # grounding data still attached
    fake_llm.mode = "error"
    fb = assistant.research_chat(db, "Forecast demand for telephones in the United States", use_llm="auto")
    assert fb["mode"] == "offline" and "XGBoost" in fb["answer"] and fb["citations"]


def test_marketing_api_llm_toggle(client, phone_id, fake_llm, db):
    fake_llm.content = json.dumps({"title": "API LLM Title", "bullet_points": ["b1"], "description": "d"})
    r = client.post(f"{API}/marketing/generate", json={"product_id": phone_id, "market_country_code": "USA", "language": "en", "use_llm": True})
    assert r.status_code == 200 and r.json()["mode"] == "llm" and r.json()["listing"]["title"] == "API LLM Title"
    r2 = client.post(f"{API}/marketing/generate", json={"product_id": phone_id, "market_country_code": "USA", "language": "en", "use_llm": False})
    assert r2.status_code == 200 and r2.json()["mode"] == "offline"
    # admin panel reports the LLM as configured, but never exposes the key
    atok = client.post(f"{API}/auth/login", json={"email": "admin@globalpilot.ai", "password": "Admin1234!"}).json()["access_token"]
    cfg = client.get(f"{API}/admin/config", headers={"Authorization": f"Bearer {atok}"}).json()
    assert cfg["llm"]["configured"] is True and cfg["demo_mode"] is False
    assert "test-key-not-real" not in json.dumps(cfg)
