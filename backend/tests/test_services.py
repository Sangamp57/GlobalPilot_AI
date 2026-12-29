"""Unit tests for deterministic services: weights, grading, profitability and marketing."""

from __future__ import annotations

import pytest

from app.services import marketing, profitability, scoring


def test_normalize_weights_defaults_and_custom():
    w = scoring.normalize_weights(None, scoring.DEFAULT_MARKET_WEIGHTS)
    assert abs(sum(w.values()) - 1.0) < 1e-3
    assert w["market_size"] == 0.25
    # market_size 3 + growth 1 + other defaults (0.15 + 0.15 + 0.10 + 0.10 = 0.5) -> total 4.5
    w2 = scoring.normalize_weights({"market_size": 3, "growth": 1}, scoring.DEFAULT_MARKET_WEIGHTS)
    assert abs(w2["market_size"] - 3 / 4.5) < 0.01 and abs(w2["growth"] - 1 / 4.5) < 0.01
    zero = scoring.normalize_weights({"market_size": 0, "growth": 0, "momentum": 0, "economic_strength": 0, "openness": 0, "stability": 0}, scoring.DEFAULT_MARKET_WEIGHTS)
    assert abs(sum(zero.values()) - 1.0) < 1e-3  # falls back to defaults


def test_normalize_weights_exact_custom():
    w = scoring.normalize_weights({"market_size": 3, "growth": 1, "momentum": 0, "economic_strength": 0, "openness": 0, "stability": 0}, scoring.DEFAULT_MARKET_WEIGHTS)
    assert w["market_size"] == 0.75 and w["growth"] == 0.25


def test_grade_thresholds():
    assert scoring.grade_for(75) == "A"
    assert scoring.grade_for(74.9) == "B"
    assert scoring.grade_for(60) == "B"
    assert scoring.grade_for(45) == "C"
    assert scoring.grade_for(44.9) == "D"


def test_minmax_with_log_and_missing():
    out = scoring._minmax({"a": 10.0, "b": 100.0, "c": None}, log_scale=False)
    assert out["a"] == 0.0 and out["b"] == 100.0 and out["c"] is None
    equal = scoring._minmax({"a": 5.0, "b": 5.0})
    assert equal["a"] == 50.0 and equal["b"] == 50.0
    logged = scoring._minmax({"a": 10.0, "b": 1000.0}, log_scale=True)
    assert logged["a"] == 0.0 and logged["b"] == 100.0


def test_profitability_formulas(db):
    data = {
        "unit_cost": 100.0, "currency": "USD", "exchange_rate": 0.15, "selling_price": 40.0,
        "freight_per_unit": 3.0, "duty_rate_pct": 10.0, "platform_fee_pct": 10.0, "payment_fee_pct": 2.0,
        "marketing_per_unit": 2.0, "other_per_unit": 1.0, "units_per_month": 200, "quantity": 50,
    }
    res = profitability.calculate_profitability(db, data)
    pu = res["per_unit"]
    assert pu["unit_cost_selling"] == 15.0
    assert pu["duty"] == 1.5
    assert pu["landed_cost"] == 19.5
    assert pu["platform_fee"] == 4.0
    assert pu["payment_fee"] == 0.8
    assert pu["total_cost"] == 27.3
    assert pu["profit"] == 12.7
    assert pu["profit_margin_pct"] == 31.75
    assert pu["roi_pct"] == 46.52
    # break-even = (19.5 + 2 + 1) / (1 - 0.12) = 25.568 -> 25.57
    assert pu["break_even_price"] == 25.57
    assert res["monthly"] == {"units": 200, "revenue": 8000.0, "total_cost": 5460.0, "profit": 2540.0}
    assert res["order"] == {"units": 50, "revenue": 2000.0, "total_cost": 1365.0, "profit": 635.0}
    assert res["inputs"]["exchange_rate_source"] == "user-provided"
    assert not any("Duty rate is 0%" in w for w in res["warnings"])
    assert res["classification"]["note"]


def test_profitability_loss_warning_and_zero_duty_warning(db):
    res = profitability.calculate_profitability(db, {"unit_cost": 300.0, "currency": "USD", "selling_price": 20.0, "exchange_rate": 0.15})
    assert res["per_unit"]["profit"] < 0
    assert res["per_unit"]["profit_margin_pct"] < 0
    assert any("Loss-making" in w for w in res["warnings"])
    assert any("Duty rate is 0%" in w for w in res["warnings"])


def test_profitability_auto_fx(db):
    res = profitability.calculate_profitability(db, {"unit_cost": 100.0, "currency": "EUR", "selling_price": 50.0})
    assert 0.05 < res["inputs"]["exchange_rate"] < 0.3
    assert "automatic" in res["inputs"]["exchange_rate_source"]
    assert any("exchange rate was filled automatically" in w.lower() for w in res["warnings"])


def test_profitability_unsupported_currency(db):
    with pytest.raises(profitability.ProfitabilityError) as exc:
        profitability.calculate_profitability(db, {"unit_cost": 100.0, "currency": "XYZ", "selling_price": 20.0})
    assert exc.value.status_code == 400


def test_compare_requires_same_currency_and_picks_best(db):
    base = {"unit_cost": 100.0, "currency": "USD", "exchange_rate": 0.15, "selling_price": 30.0}
    cmp_ = profitability.compare_scenarios(db, [{"name": "Low", **base}, {"name": "High", **{**base, "selling_price": 45.0}}])
    assert cmp_["best_scenario"] == "High"
    assert [s["name"] for s in cmp_["scenarios"]] == ["Low", "High"]
    with pytest.raises(profitability.ProfitabilityError):
        profitability.compare_scenarios(db, [{"name": "A", **base}, {"name": "B", **{**base, "currency": "EUR"}}])
    with pytest.raises(profitability.ProfitabilityError):
        profitability.compare_scenarios(db, [{"name": "Only", **base}])


def test_marketing_offline_all_languages(db, phone_id):
    from app.models import Country, Product

    product = db.get(Product, phone_id)
    market = db.get(Country, "USA")
    for lang in marketing.LANGUAGES:
        res = marketing.generate_marketing(db, product, market, language=lang, channel="social", tone="premium", features=["Feature X"], use_llm=False)
        ls = res["listing"]
        assert res["mode"] == "offline"
        assert res["language"] == lang
        assert ls["title"] and len(ls["title"]) > 8
        assert len(ls["bullet_points"]) >= 5
        assert len(ls["seo_keywords"]) >= 8
        assert len(ls["ad_headlines"]) == 5
        assert len(ls["ad_descriptions"]) == 3
        assert len(ls["campaign_ideas"]) == 3
        assert len(ls["hashtags"]) == 8
        assert "no sales" in res["disclaimer"].lower()
        assert res["sources"]
    zh = marketing.generate_marketing(db, product, market, language="zh", use_llm=False)
    assert "电话" in zh["listing"]["title"] or "电话" in zh["listing"]["description"]
    assert "美国" in zh["listing"]["title"]


def test_marketing_unknown_language_falls_back_to_english(db, phone_id):
    from app.models import Country, Product

    res = marketing.generate_marketing(db, db.get(Product, phone_id), db.get(Country, "DEU"), language="xx", use_llm=False)
    assert res["language"] == "en" and res["mode"] == "offline"
