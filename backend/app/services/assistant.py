"""AI research assistant: grounded deterministic intents (offline) with optional LLM rephrasing."""

from __future__ import annotations

import re
from typing import Any

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import Competitor, Country, Product, Project, Supplier, User
from app.services import forecasting, marketing, profitability, scoring
from app.services.competitor import analyze_competitors
from app.services.llm import chat_json, llm_available
from app.services.serializers import now_iso
from app.services.supplier import evaluate_suppliers

SYSTEM_PROMPT = (
    "You are the GlobalPilot AI research assistant for cross-border e-commerce. Answer using ONLY the DATA, EVIDENCE and DRAFT ANSWER provided. "
    "Never introduce numbers, companies, tariffs, prices, forecasts or claims that are not in the provided material. "
    "If the evidence is insufficient, say so explicitly. Answer in the same language as the user's question. Return ONLY a JSON object: {\"answer\": \"...\"}."
)

SUGGESTIONS = {
    "en": {
        "market": ["Compare the top 3 markets by score for this product", "What are the inflation and GDP per capita of the top market?", "Forecast demand for this product in the top market"],
        "forecast": ["Which model was selected and why?", "Compare markets for this product", "Calculate profitability for this product"],
        "profitability": ["Compare two pricing scenarios", "Which suppliers are cheapest for this product?", "Analyze competitors for this product"],
        "suppliers": ["Evaluate suppliers for another product", "Analyze competitor prices", "Calculate profitability with a supplier price"],
        "competitors": ["Evaluate suppliers for this product", "Calculate profitability for this product", "Show demand forecast for this product"],
        "trade_rules": ["Which markets have the strongest import demand?", "Forecast demand for this product", "What is the HS mapping for this product?"],
        "hs_code": ["Show trade flows for this product", "Which markets are best for this product?", "Forecast demand for this product"],
        "products": ["Compare markets for the top product", "Forecast demand for the top product", "Explain the opportunity score"],
        "marketing": ["Generate a Chinese listing for this product", "Forecast demand for this product", "Analyze competitor prices"],
        "help": ["Which product has the highest opportunity score?", "Which markets are best for HS 8517?", "Forecast demand for telephones in the United States"],
        "general": ["Which product has the highest opportunity score?", "Which markets are best for HS 8517?", "Analyze suppliers for HS 8517"],
    },
    "zh": {
        "market": ["比较得分最高的3个市场", "排名第一市场的通胀和人均GDP是多少？", "预测该产品在第一名市场的需求"],
        "forecast": ["为什么选择这个模型？", "比较该产品在不同市场的机会", "计算该产品的盈利能力"],
        "profitability": ["比较两个定价方案", "该产品哪些供应商最便宜？", "分析该产品的竞争对手"],
        "suppliers": ["评估另一个产品的供应商", "分析竞争对手价格", "用供应商价格计算利润"],
        "competitors": ["评估该产品的供应商", "计算该产品的利润", "查看该产品的需求预测"],
        "trade_rules": ["哪些市场的进口需求最强？", "预测该产品的需求", "查询该产品的HS编码映射"],
        "hs_code": ["查看该产品的贸易流向", "该产品最适合哪些市场？", "预测该产品的需求"],
        "products": ["比较排名第一产品的主要市场", "预测排名第一产品的需求", "解释机会评分是如何计算的"],
        "marketing": ["为该产品生成中文listing文案", "预测该产品的需求", "分析竞争对手价格"],
        "help": ["哪个产品的机会评分最高？", "HS 8517 最适合哪些市场？", "预测美国对电话设备的需求"],
        "general": ["哪个产品的机会评分最高？", "HS 8517 最适合哪些市场？", "分析 HS 8517 的供应商"],
    },
}


def _is_zh(text: str) -> bool:
    return bool(re.search(r"[\u4e00-\u9fff]", text))


def detect_intent(message: str) -> str:
    m = message.lower()
    # A message that contains both a unit cost and a selling price is a profitability calculation,
    # even if it also mentions duty rates (which would otherwise trigger the trade-rules intent).
    pricing_probe = _extract_pricing(message)
    if "unit_cost" in pricing_probe and "selling_price" in pricing_probe:
        return "profitability"
    rules: list[tuple[str, list[str]]] = [
        ("trade_rules", ["tariff", "duty", "duties", "customs", "legal", "regulation", "compliance", "tax rate", "关税", "税率", "法规", "合规", "清关", "法律"]),
        ("hs_code", ["hs code", "hs-code", "hscode", "harmonized", "hs classification", "hs编码", "海关编码", "商品编码", "hs 编码", "归类"]),
        ("profitability", ["profit", "margin", "roi", "break-even", "breakeven", "unit cost", "landed cost", "利润", "毛利", "利润率", "盈亏", "成本", "定价", "赚"]),
        ("forecast", ["forecast", "demand", "predict", "projection", "future", "trend", "预测", "需求", "趋势", "未来"]),
        ("suppliers", ["supplier", "manufacturer", "vendor", "factory", "sourcing", "供应商", "厂家", "工厂", "采购"]),
        ("competitors", ["competitor", "competition", "rival", "positioning", "竞品", "竞争", "对手"]),
        ("marketing", ["marketing", "listing", "seo", "keyword", "advertis", "campaign", "copywriting", "slogan", "营销", "文案", "关键词", "广告", "推广", "标题", "种草"]),
        ("products", ["what to sell", "which to sell", "which product", "best product", "top product", "product to sell", "product recommend", "product opportunity", "product ranking", "opportunity ranking", "选品", "卖什么", "好卖", "哪个产品", "什么产品", "推荐产品", "产品推荐", "产品排名", "产品机会", "最高的产品"]),
        ("market", ["market", "country", "countries", "where to sell", "export to", "opportunity", "市场", "国家", "出口", "机会", "哪个国家"]),
        ("help", ["hello", "hi ", "help", "what can you do", "你好", "帮助", "能做什么", "怎么用"]),
    ]
    for intent, keys in rules:
        if any(k in m for k in keys):
            return intent
    return "general"


def _find_country(db: Session, message: str) -> Country | None:
    m = message.lower()
    countries = db.scalars(select(Country)).all()
    for c in sorted(countries, key=lambda x: -len(x.name_en)):
        if c.name_en.lower() in m or c.name_zh in message:
            return c
    # Codes are matched case-sensitively (uppercase) to avoid false positives on ordinary words (e.g. "are" vs ARE).
    for c in countries:
        if re.search(rf"(?<![A-Za-z]){c.code}(?![A-Za-z])", message) or re.search(rf"(?<![A-Za-z]){c.iso2}(?![A-Za-z])", message):
            return c
    return None


def _find_product(db: Session, message: str, product_id: int | None, project: Project | None) -> Product | None:
    if product_id:
        p = db.get(Product, product_id)
        if p:
            return p
    if project and project.product_id:
        p = db.get(Product, project.product_id)
        if p:
            return p
    m = message.lower()
    products = db.scalars(select(Product).order_by(Product.hs_code)).all()
    for p in products:
        if p.hs_code in message or p.name_en.lower() in m or p.name_zh in message:
            return p
    for p in products:
        for kw in (p.keywords or []):
            if len(str(kw)) >= 3 and str(kw).lower() in m:
                return p
    return None


def _extract_pricing(message: str) -> dict[str, Any]:
    m = message.lower()
    out: dict[str, Any] = {}
    currency = "USD"
    if "€" in m or "eur" in m or "欧元" in message:
        currency = "EUR"
    elif "£" in m or "gbp" in m or "英镑" in message:
        currency = "GBP"
    out["currency"] = currency

    def grab(pattern: str) -> float | None:
        match = re.search(pattern, m)
        if not match:
            return None
        try:
            return float(match.group(1))
        except (TypeError, ValueError):
            return None

    cost = grab(r"(?:cost|成本|进价|采购价?|unit cost)[^0-9]{0,12}?([0-9]+(?:\.[0-9]+)?)")
    if cost is not None:
        out["unit_cost"] = cost
    price = grab(r"(?:selling price|sell(?:ing)?(?:\s+at|\s+for)?|price|售价|卖|定价)[^0-9]{0,12}?([0-9]+(?:\.[0-9]+)?)")
    if price is not None:
        out["selling_price"] = price
    freight = grab(r"(?:shipping|freight|物流|运费)[^0-9]{0,12}?([0-9]+(?:\.[0-9]+)?)")
    if freight is not None:
        out["freight_per_unit"] = freight
    duty = grab(r"(?:duty|tariff|关税)[^0-9]{0,12}?([0-9]+(?:\.[0-9]+)?)\s*%")
    if duty is not None:
        out["duty_rate_pct"] = duty
    platform = grab(r"(?:platform|commission|佣金|平台费)[^0-9]{0,12}?([0-9]+(?:\.[0-9]+)?)\s*%")
    if platform is not None:
        out["platform_fee_pct"] = platform
    payment = grab(r"(?:payment|支付)[^0-9]{0,12}?([0-9]+(?:\.[0-9]+)?)\s*%")
    if payment is not None:
        out["payment_fee_pct"] = payment
    ads = grab(r"(?:marketing|ads?|广告)[^0-9]{0,12}?([0-9]+(?:\.[0-9]+)?)")
    if ads is not None:
        out["marketing_per_unit"] = ads
    return out


def _fmt_usd(v: float) -> str:
    if abs(v) >= 1e9:
        return f"US${v / 1e9:,.2f}B"
    if abs(v) >= 1e6:
        return f"US${v / 1e6:,.2f}M"
    return f"US${v:,.2f}"


def _citation(title: str, source: str, detail: str, url: str | None = None, data_year: int | None = None) -> dict[str, Any]:
    return {"title": title, "source": source, "detail": detail, "url": url, "data_year": data_year}


def _evidence(label: str, value: str, source: str) -> dict[str, str]:
    return {"label": label, "value": value, "source": source}


def _resolve_default_market(db: Session, product: Product) -> tuple[Country | None, dict | None]:
    scores = scoring.score_markets(db, product)
    if not scores["results"]:
        return None, scores
    top = scores["results"][0]
    country = db.get(Country, top["country_code"])
    return country, scores


def _answer_offline(
    db: Session,
    message: str,
    intent: str,
    product: Product | None,
    market: Country | None,
    user: User | None,
    include_demo: bool = True,
) -> dict[str, Any]:
    zh = _is_zh(message)
    citations: list[dict[str, Any]] = []
    evidence: list[dict[str, str]] = []
    limitations: list[str] = []
    answer = ""

    # Resolve a sensible default product for product-dependent intents when none was specified.
    if product is None and intent in ("market", "forecast", "suppliers", "competitors", "marketing", "hs_code", "trade_rules"):
        top_opps = scoring.product_opportunities(db, limit=1)
        if top_opps["results"]:
            product = db.get(Product, top_opps["results"][0]["product_id"])

    if intent in ("help", "general"):
        if intent == "help" or not message.strip():
            answer = (
                "我是 GlobalPilot AI 研究助手。我可以基于平台的真实贸易数据、World Bank 指标、训练好的预测模型和你的数据集回答："
                "1) 哪个市场/产品机会最高；2) 某产品在某市场的需求预测；3) 利润/毛利测算（提供成本与售价数字即可）；4) 供应商评估；"
                "5) 竞品价格分析；6) 营销文案；7) HS 编码映射与官方关税查询入口。所有数字都会附带数据来源，未经验证的关税或法律要求不会编造。"
                if zh
                else "I am the GlobalPilot AI research assistant. I answer questions from the platform's real trade data, World Bank indicators, trained forecasting models and your datasets: "
                "1) top product/market opportunities; 2) demand forecasts for a product and market; 3) profit and margin calculations (just include cost and price numbers); "
                "4) supplier evaluation; 5) competitor price analysis; 6) marketing copy; 7) HS-code mapping and official tariff lookup links. "
                "Every number is tied to a data source, and no tariff rate or legal requirement is ever invented."
            )
            opps = scoring.product_opportunities(db, limit=3)
            if opps["results"]:
                lines = []
                for r in opps["results"]:
                    lines.append(
                        f"#{r['rank']} {r['name_en']} / {r['name_zh']} (HS {r['hs_code']}): opportunity score {r['opportunity_score']}/100; latest imports {_fmt_usd(r['total_imports_usd'])}; best market {r['best_market']['name_en'] if r['best_market'] else 'n/a'}"
                    )
                    evidence.append(_evidence(f"Opportunity score — HS {r['hs_code']}", f"{r['opportunity_score']}/100 (top market: {r['best_market']['name_en'] if r['best_market'] else 'n/a'})", "GlobalPilot Product Discovery Agent"))
                answer += ("\n\n当前机会评分最高的产品：\n" if zh else "\n\nCurrent top products by opportunity score:\n") + "\n".join(lines)
                citations.append(_citation("Product opportunity ranking", "GlobalPilot Product Discovery Agent (UN Comtrade + World Bank)", "Weighted score of import size, growth, momentum and average market score.", scoring.COMTRADE_SOURCE["url"], opps["results"][0]["latest_year"]))
            return {"answer": answer, "intent": intent, "citations": citations, "evidence": evidence, "limitations": limitations}

    if product is None and intent in ("market", "forecast", "suppliers", "competitors", "marketing", "hs_code", "trade_rules"):
        return {"answer": "No product data is available to answer this question yet. Load the dataset with the seed script first.", "intent": intent, "citations": [], "evidence": [], "limitations": []}

    # ---------------- market intelligence ----------------
    if intent == "market":
        res = scoring.score_markets(db, product, country_codes=[market.code] if market else None)
        rows = res["results"]
        if not rows:
            answer = f"No comparable import data is available for HS {product.hs_code} ({product.name_en})."
            return {"answer": answer, "intent": intent, "citations": citations, "evidence": evidence, "limitations": ["Requested market was excluded: " + "; ".join(e["reason"] for e in res["excluded"])]}
        top = rows[:3]
        head = f"市场机会评分（HS {product.hs_code} {product.name_zh}，默认权重）：" if zh else f"Market opportunity scores for HS {product.hs_code} ({product.name_en}) with default weights:"
        lines = []
        for r in top:
            c = r["components"]
            if zh:
                lines.append(
                    f"#{r['rank']} {r['country_name']}（{r['name_zh']}）：{r['score']}/100（{r['grade']}级），{r['latest_year']}年进口额 {_fmt_usd(r['latest_imports_usd'])}，"
                    f"进口CAGR {r['import_cagr_pct'] if r['import_cagr_pct'] is not None else 'n/a'}%，最强项 {max(c, key=lambda k: c[k]['contribution'])}，最弱项 {min(c, key=lambda k: c[k]['normalized'])}。"
                )
            else:
                lines.append(
                    f"#{r['rank']} {r['country_name']} ({r['country_code']}): score {r['score']}/100 (grade {r['grade']}), {r['latest_year']} imports {_fmt_usd(r['latest_imports_usd'])}, "
                    f"import CAGR {r['import_cagr_pct'] if r['import_cagr_pct'] is not None else 'n/a'}%; strongest driver: {max(c, key=lambda k: c[k]['contribution'])}, weakest: {min(c, key=lambda k: c[k]['normalized'])}."
                )
            evidence.append(_evidence(f"{r['country_name']} opportunity score", f"{r['score']}/100 (grade {r['grade']}); latest imports {_fmt_usd(r['latest_imports_usd'])} ({r['latest_year']}); CAGR {r['import_cagr_pct']}%", "GlobalPilot Market Intelligence Agent (UN Comtrade + World Bank)"))
            citations.append(_citation(f"Market score — {r['country_name']} (HS {product.hs_code})", "GlobalPilot Market Intelligence Agent; UN Comtrade; World Bank WDI", r["explanation"], scoring.COMTRADE_SOURCE["url"], r["latest_year"]))
        answer = head + "\n" + "\n".join(lines)
        if zh:
            answer += "\n\n评分是基于进口规模、进口增速、近期动能、人均GDP、贸易开放度和通胀稳定性六项指标的加权相对评分，反映贸易需求而非终端消费销量。"
        else:
            answer += "\n\nScores are relative weighted values over import size, import growth, recent momentum, GDP per capita, trade openness and inflation stability — a trade-based demand proxy, not consumer sales."
        if res["excluded"]:
            limitations.append("Excluded markets: " + "; ".join(f"{e['country_code']} ({e['reason']})" for e in res["excluded"][:5]))
        return {"answer": answer, "intent": intent, "citations": citations, "evidence": evidence, "limitations": limitations}

    # ---------------- demand forecasting ----------------
    if intent == "forecast":
        target, _ = (market, None) if market else _resolve_default_market(db, product)
        if target is None:
            return {"answer": "No market with sufficient import history is available to forecast this product.", "intent": intent, "citations": [], "evidence": [], "limitations": []}
        try:
            fc = forecasting.forecast_series(db, product, target, "best", 3, persist=False)
        except forecasting.ForecastError as exc:
            return {"answer": f"Forecast unavailable: {exc.detail}", "intent": intent, "citations": [], "evidence": [], "limitations": [exc.detail]}
        last = fc["forecast"][-1]
        met = fc["metrics"]
        if zh:
            answer = (
                f"需求预测（HS {product.hs_code} {product.name_zh}，市场：{target.name_zh}）：使用 {fc['model_label']} 模型。"
                f"{fc['history'][-1]['year']}年实际进口额为 {_fmt_usd(fc['history'][-1]['value'])}，预计 {last['year']} 年达到 {_fmt_usd(last['value'])}"
                f"（90%区间 {_fmt_usd(last['lower'])} – {_fmt_usd(last['upper'])}）。"
                f"留出样本回测 WAPE {met['wape_pct']}%，MAE {_fmt_usd(met['mae'])}。" if met["wape_pct"] is not None else
                f"需求预测（HS {product.hs_code} {product.name_zh}，市场：{target.name_zh}）：使用 {fc['model_label']} 模型，{last['year']} 年预计进口额 {_fmt_usd(last['value'])}。"
            )
            answer += "\n注意：国际进口统计是需求代理指标，并非直接消费者销量；预测为年度一步递归预测，区间为近似90%区间。"
        else:
            answer = (
                f"Demand forecast for HS {product.hs_code} ({product.name_en}) in {target.name_en}: model {fc['model_label']}. "
                f"Imports were {_fmt_usd(fc['history'][-1]['value'])} in {fc['history'][-1]['year']} and are projected at {_fmt_usd(last['value'])} in {last['year']} "
                f"(90% interval {_fmt_usd(last['lower'])} – {_fmt_usd(last['upper'])})."
                + (f" Held-out backtest WAPE {met['wape_pct']}%, MAE {_fmt_usd(met['mae'])}." if met["wape_pct"] is not None else "")
            )
            answer += "\nNote: international import statistics are a trade-based demand proxy, not direct consumer sales; multi-year forecasts are recursive and the 90% interval is approximate."
        for h in fc["forecast"]:
            evidence.append(_evidence(f"Forecast {h['year']}", f"{_fmt_usd(h['value'])} (90% interval {_fmt_usd(h['lower'])} – {_fmt_usd(h['upper'])})", f"GlobalPilot Demand Forecasting Agent — {fc['model_label']}"))
        if met["wape_pct"] is not None:
            evidence.append(_evidence("Held-out backtest metrics", f"MAE {_fmt_usd(met['mae'])}, RMSE {_fmt_usd(met['rmse'])}, WAPE {met['wape_pct']}%", "GlobalPilot forecast evaluation (2022–2025 one-step-ahead)"))
        citations.append(_citation(f"Forecast — HS {product.hs_code} in {target.code}", "GlobalPilot Demand Forecasting Agent; UN Comtrade", fc["interpretation"], scoring.COMTRADE_SOURCE["url"], fc["history"][-1]["year"]))
        citations.append(_citation("Model evaluation", "GlobalPilot AI — MODEL_EVALUATION.md", f"Selected model: {fc['model_used']}; global selection by validation WAPE.", None, None))
        limitations.extend(fc["limitations"][:3])
        return {"answer": answer, "intent": intent, "citations": citations, "evidence": evidence, "limitations": limitations}

    # ---------------- profitability ----------------
    if intent == "profitability":
        parsed = _extract_pricing(message)
        if "unit_cost" in parsed and "selling_price" in parsed:
            try:
                res = profitability.calculate_profitability(db, parsed)
            except profitability.ProfitabilityError as exc:
                return {"answer": f"Profitability calculation failed: {exc.detail}", "intent": intent, "citations": [], "evidence": [], "limitations": [exc.detail]}
            pu = res["per_unit"]
            cur = res["currency"]
            if zh:
                answer = (
                    f"按你提供的假设（单位成本 ¥{pu['unit_cost_cny']:.2f}，售价 {cur} {pu['selling_price']:.2f}），自动汇率 1 CNY = {res['inputs']['exchange_rate']:.4f} {cur}："
                    f"到岸成本 {cur} {pu['landed_cost']:.2f}，总成本 {cur} {pu['total_cost']:.2f}，单件利润 {cur} {pu['profit']:.2f}，利润率 {pu['profit_margin_pct']:.2f}%，"
                    f"ROI {pu['roi_pct']}%，盈亏平衡价 {cur} {pu['break_even_price']}。"
                )
            else:
                answer = (
                    f"Using your assumptions (unit cost CNY {pu['unit_cost_cny']:.2f}, selling price {cur} {pu['selling_price']:.2f}, FX 1 CNY = {res['inputs']['exchange_rate']:.4f} {cur}): "
                    f"landed cost {cur} {pu['landed_cost']:.2f}, total cost {cur} {pu['total_cost']:.2f}, profit per unit {cur} {pu['profit']:.2f}, "
                    f"margin {pu['profit_margin_pct']:.2f}%, ROI {pu['roi_pct']}%, break-even price {cur} {pu['break_even_price']}."
                )
            for w in res["warnings"]:
                answer += ("\n注意：" if zh else "\nNote: ") + w
            for k in ("unit_cost_selling", "duty", "platform_fee", "payment_fee", "profit", "profit_margin_pct", "break_even_price"):
                evidence.append(_evidence(k.replace("_", " "), f"{cur} {pu[k]}" if k not in ("profit_margin_pct",) else f"{pu[k]}%", "GlobalPilot Profitability Calculator (user-provided assumptions)"))
            citations.append(_citation("Profitability calculation", "GlobalPilot Profitability Analysis Agent", "Deterministic landed-cost and margin formulas using user-provided assumptions and stored reference FX rates.", None, None))
            limitations.extend(res["classification"]["estimated"][:1] + ["Duty rate is taken from your message or defaults to 0% — official tariffs are not verified by GlobalPilot AI."])
            return {"answer": answer, "intent": intent, "citations": citations, "evidence": evidence, "limitations": limitations}
        answer = (
            "我可以直接测算利润：请在问题中包含单位成本（人民币）和售价（外币），例如“成本 35 元，售价 25 美元，运费 3 美元，关税 5%，平台佣金 8%”。"
            "计算器还会使用默认平台佣金 8%、支付手续费 2.5%、营销 0、其他费用 0；汇率自动取自平台缓存的参考汇率，你也可以在“盈利能力”页面手动修改。"
            "输出包括到岸成本、总成本、单件利润、利润率、ROI 和盈亏平衡价。关税需由你提供并核对官方税率。"
            if zh
            else "I can calculate profit directly if you include a unit cost (CNY) and a selling price, for example: \"cost 35, selling price 25 USD, shipping 3, duty 5%, platform fee 8%\". "
            "The calculator applies default platform fee 8%, payment fee 2.5%, marketing 0 and other costs 0; the exchange rate is auto-filled from stored reference rates and can be edited on the Profitability page. "
            "Outputs include landed cost, total cost, profit per unit, margin, ROI and break-even price. Duty rates must come from you — verify official tariffs separately."
        )
        citations.append(_citation("Profitability calculator", "GlobalPilot Profitability Analysis Agent", "Landed cost = product cost + freight + duty; total cost adds platform/payment fees, marketing and other costs.", None, None))
        return {"answer": answer, "intent": intent, "citations": citations, "evidence": evidence, "limitations": limitations}

    # ---------------- suppliers ----------------
    if intent == "suppliers":
        query = select(Supplier).where(Supplier.product_id == product.id)
        all_rows = db.scalars(query).all()
        visible = [s for s in all_rows if s.verification_status == "demo_sample" or (user is not None and s.created_by == user.id)]
        if not include_demo:
            visible = [s for s in visible if s.verification_status != "demo_sample"]
        res = evaluate_suppliers(db, product, visible)
        if not res["results"]:
            answer = ("目前没有可用于该产品的供应商记录，请在“供应商评估”页面上传你们的供应商数据（或开启演示样本数据）。"
                      if zh else "There are no supplier records for this product yet. Upload your own supplier data on the Supplier Evaluation page (or enable the clearly labeled demo sample dataset).")
            return {"answer": answer, "intent": intent, "citations": citations, "evidence": evidence, "limitations": [res["disclaimer"]]}
        lines = []
        for r in res["results"][:4]:
            flag = "，样本数据" if "demo_sample" in r["flags"] and zh else (", demo sample" if "demo_sample" in r["flags"] else "")
            lines.append(
                f"#{r['rank']} {r['name']}: {r['total_score']}/100 (grade {r['grade']}{flag}); price US${r['components']['price']['raw_usd']}/unit, lead time {r['components']['delivery']['raw']} days, on-time {r['components']['reliability']['raw']}%, defect {r['components']['quality']['raw']}%"
            )
            evidence.append(_evidence(f"Supplier {r['name']}", f"score {r['total_score']} (grade {r['grade']}), flags: {', '.join(r['flags'])}", "GlobalPilot Supplier Evaluation Agent"))
        answer = (f"供应商评估（HS {product.hs_code} {product.name_zh}，权重 price/delivery/reliability/quality = {res['weights']}）：\n" if zh else f"Supplier evaluation for HS {product.hs_code} ({product.name_en}), weights price/delivery/reliability/quality = {res['weights']}:\n") + "\n".join(lines)
        if any("demo_sample" in r["flags"] for r in res["results"]):
            answer += ("\n注意：其中包含明确标注的演示样本数据，不代表真实供应商。" if zh else "\nNote: records flagged 'demo_sample' are fictional sample data for workflow demonstration, not real suppliers.")
        citations.append(_citation("Supplier evaluation", "GlobalPilot Supplier Evaluation Agent", res["disclaimer"], None, None))
        limitations.append("Scores are relative to the evaluated supplier set; missing on-time or defect data uses a neutral 50.")
        return {"answer": answer, "intent": intent, "citations": citations, "evidence": evidence, "limitations": limitations}

    # ---------------- competitors ----------------
    if intent == "competitors":
        rows = db.scalars(select(Competitor).where(Competitor.product_id == product.id)).all()
        visible = [c for c in rows if c.source_type == "demo_sample" or (user is not None and c.created_by == user.id)]
        if not include_demo:
            visible = [c for c in visible if c.source_type != "demo_sample"]
        res = analyze_competitors(db, product, visible)
        if res["count"] == 0:
            answer = ("目前没有可用于该产品的竞品数据，请在“竞品分析”页面录入或导入已获授权的竞品数据。"
                      if zh else "There is no competitor dataset for this product yet. Add or import your own authorized competitor data on the Competitor Analysis page.")
            return {"answer": answer, "intent": intent, "citations": citations, "evidence": evidence, "limitations": [res["disclaimer"]]}
        st = res["stats"]
        demo = any(p["source_type"] == "demo_sample" for p in res["positioning"])
        if zh:
            answer = (
                f"竞品价格分析（HS {product.hs_code} {product.name_zh}，共 {res['count']} 条记录，币种 {res['currency']}）："
                f"中位价 {st['median_price']}，均价 {st['mean_price']}，区间 {st['min_price']}–{st['max_price']}，"
                f"平均评分 {st['avg_rating'] if st['avg_rating'] is not None else '暂无'}。\n" + "\n".join(f"- {o}" for o in res["opportunities"][:4])
            )
        else:
            answer = (
                f"Competitor price analysis for HS {product.hs_code} ({product.name_en}), {res['count']} records in {res['currency']}: "
                f"median {st['median_price']}, mean {st['mean_price']}, range {st['min_price']}–{st['max_price']}, average rating {st['avg_rating'] if st['avg_rating'] is not None else 'n/a'}.\n"
                + "\n".join(f"- {o}" for o in res["opportunities"][:4])
            )
        if demo:
            answer += ("\n注意：数据集包含演示样本记录（demo_sample），并非真实竞品数据。" if zh else "\nNote: the dataset includes clearly labeled demo_sample records (fictional), not real competitor data.")
        for ev in res["evidence"][:4]:
            evidence.append(_evidence(ev["label"], ev["value"], ev["source"]))
        citations.append(_citation("Competitor analysis", "GlobalPilot Competitor Analysis Agent", res["disclaimer"], None, None))
        return {"answer": answer, "intent": intent, "citations": citations, "evidence": evidence, "limitations": [res["disclaimer"]]}

    # ---------------- trade rules / tariffs ----------------
    if intent == "trade_rules":
        links = "; ".join(f"{x['name']}: {x['url']}" for x in scoring.OFFICIAL_HS_LOOKUP)
        if zh:
            answer = (
                f"我不能提供或推测关税税率、合规或法律要求——GlobalPilot AI 不包含经核实的关税与法规数据库，编造这些数字会带来合规风险。"
                f"HS {product.hs_code}（{product.name_zh}）的官方查询入口：{links}。"
                "请以进口国海关/官方税则为准；确定税率后可在“盈利能力”计算器中作为假设输入进行情景测算。"
            )
        else:
            answer = (
                f"I cannot provide or guess tariff rates, legal or compliance requirements — GlobalPilot AI does not include a verified tariff/legal database and will not invent them. "
                f"For HS {product.hs_code} ({product.name_en}), consult the official sources: {links}. "
                "Once you have the official rate, enter it as an assumption in the Profitability calculator for scenario analysis."
            )
        for link in scoring.OFFICIAL_HS_LOOKUP:
            citations.append(_citation(link["name"], "Official tariff / nomenclature portal", f"Official lookup portal for HS {product.hs_code}; no rate is reproduced by GlobalPilot AI.", link["url"], None))
        limitations.append("Tariff rates and legal requirements are not verified by GlobalPilot AI; always confirm with the destination customs authority.")
        return {"answer": answer, "intent": intent, "citations": citations, "evidence": evidence, "limitations": limitations}

    # ---------------- HS code mapping ----------------
    if intent == "hs_code":
        words = [w for w in re.findall(r"[a-zA-Z\u4e00-\u9fff]+", message.lower()) if len(w) >= 3 and w not in {"what", "which", "code", "hs", "for", "the", "product", "编码", "海关", "查询"}]
        matches = []
        for p in db.scalars(select(Product).order_by(Product.hs_code)).all():
            hay = " ".join([p.name_en, p.name_zh, p.category, p.description_en, " ".join(p.keywords or [])]).lower()
            if not words or any(w in hay for w in words):
                matches.append(p)
        if not matches:
            matches = [product]
        lines = []
        for p in matches[:6]:
            links = ", ".join(x["name"] for x in scoring.OFFICIAL_HS_LOOKUP)
            lines.append(f"HS {p.hs_code} — {p.name_en} / {p.name_zh} ({p.category}). Official lookup: {links}")
            evidence.append(_evidence(f"HS {p.hs_code}", f"{p.name_en} / {p.name_zh}", "GlobalPilot AI product catalog (HS4 classification)"))
            citations.append(_citation(f"HS {p.hs_code} — {p.name_en}", "GlobalPilot Trade Intelligence Agent; WCO/WTO/national customs portals", p.description_en, scoring.OFFICIAL_HS_LOOKUP[0]["url"], None))
        answer = ("HS 编码映射（HS4 层级；具体 6/8/10 位子目及税率请通过官方入口核对）：\n" if zh else "HS-code mapping at HS4 level (verify national 6/8/10-digit subheadings and rates via the official portals):\n") + "\n".join(lines)
        limitations.append("Mappings are editorial HS4 catalog classifications; national tariff lines and rates must be verified officially.")
        return {"answer": answer, "intent": intent, "citations": citations, "evidence": evidence, "limitations": limitations}

    # ---------------- product discovery ----------------
    if intent == "products":
        opps = scoring.product_opportunities(db, limit=5)
        lines = []
        for r in opps["results"]:
            lines.append(
                f"#{r['rank']} HS {r['hs_code']} {r['name_en']} / {r['name_zh']}: opportunity {r['opportunity_score']}/100 (size {r['breakdown']['size']}, growth {r['breakdown']['growth']}, momentum {r['breakdown']['momentum']}, market {r['breakdown']['market']}); "
                f"latest imports {_fmt_usd(r['total_imports_usd'])}; CAGR {r['cagr_pct']}%; best market {r['best_market']['name_en'] if r['best_market'] else 'n/a'}"
            )
            evidence.append(_evidence(f"HS {r['hs_code']} opportunity", f"{r['opportunity_score']}/100; imports {_fmt_usd(r['total_imports_usd'])}; top market {r['best_market']['name_en'] if r['best_market'] else 'n/a'}", "GlobalPilot Product Discovery Agent"))
        answer = ("按默认权重的产品机会排名（基于20个HS4品类在40个市场的进口数据）：\n" if zh else "Top products by default-weight opportunity score (20 HS4 categories across 40 tracked markets):\n") + "\n".join(lines)
        answer += ("\n评分 = 规模30% + 增速30% + 动能20% + 平均市场评分20%，为相对评分，不构成盈利保证。" if zh else "\nScore = size 30% + growth 30% + momentum 20% + average market score 20%. Scores are relative and not a profit guarantee.")
        citations.append(_citation("Product opportunity ranking", "GlobalPilot Product Discovery Agent (UN Comtrade + World Bank)", opps["methodology"], scoring.COMTRADE_SOURCE["url"], opps["results"][0]["latest_year"] if opps["results"] else None))
        return {"answer": answer, "intent": intent, "citations": citations, "evidence": evidence, "limitations": limitations}

    # ---------------- marketing ----------------
    if intent == "marketing":
        target, _ = (market, None) if market else _resolve_default_market(db, product)
        if target is None:
            target = db.scalar(select(Country).order_by(Country.name_en))
        lang = "zh" if zh else "en"
        res = marketing.generate_marketing(db, product, target, language=lang, channel="marketplace", tone="professional", features=[], use_llm=False)
        ls = res["listing"]
        answer = (f"营销文案草稿（{res['language_label']}，市场：{target.name_zh}，模式：离线模板）：\n标题：{ls['title']}\n卖点：\n" if zh else f"Marketing copy draft ({res['language_label']}, market: {target.name_en}, mode: offline templates):\nTitle: {ls['title']}\nBullets:\n")
        answer += "\n".join(f"- {b}" for b in ls["bullet_points"][:4])
        answer += ("\nSEO关键词：" if zh else "\nSEO keywords: ") + ", ".join(ls["seo_keywords"][:10])
        answer += ("\n\n文案不包含销量、排名、认证或价格承诺；完整版本（广告标题、广告描述、活动创意、多语言）可在“营销工作室”生成。" if zh else "\n\nThe copy contains no sales, ranking, certification or price claims. Generate the full version (ad headlines, ad descriptions, campaign ideas, six languages) in the Marketing Studio.")
        evidence.append(_evidence("Generated listing title", ls["title"], "GlobalPilot Localized Marketing Agent (offline templates)"))
        evidence.append(_evidence("SEO keywords", ", ".join(ls["seo_keywords"][:8]), "GlobalPilot Localized Marketing Agent"))
        citations.append(_citation("Localized marketing draft", "GlobalPilot Localized Marketing Agent; GlobalPilot product catalog", res["disclaimer"], None, None))
        limitations.append(res["disclaimer"])
        return {"answer": answer, "intent": intent, "citations": citations, "evidence": evidence, "limitations": limitations}

    answer = "I could not map this question to available data. Try asking about markets, demand forecasts, profitability, suppliers, competitors, marketing or HS codes."
    return {"answer": answer, "intent": "general", "citations": citations, "evidence": evidence, "limitations": limitations}


def research_chat(
    db: Session,
    message: str,
    *,
    project_id: int | None = None,
    product_id: int | None = None,
    market_code: str | None = None,
    history: list[dict[str, str]] | None = None,
    use_llm: Any = "auto",
    user: User | None = None,
    include_demo: bool = True,
) -> dict[str, Any]:
    message = (message or "").strip()
    zh = _is_zh(message)
    project: Project | None = None
    if project_id and user is not None:
        p = db.get(Project, project_id)
        if p and p.user_id == user.id:
            project = p

    intent = detect_intent(message)
    product = _find_product(db, message, product_id, project)
    market = _find_country(db, message)
    if market is None and project is not None and project.market_code:
        market = db.get(Country, project.market_code)
    if market is None and market_code:
        market = db.get(Country, market_code.upper())

    offline = _answer_offline(db, message, intent, product, market, user, include_demo)
    answer = offline["answer"]
    mode = "offline"
    model: str | None = None
    limitations = list(offline["limitations"])
    citations = offline["citations"]
    evidence = offline["evidence"]

    if llm_available(db, use_llm):
        context = {
            "question": message,
            "detected_intent": intent,
            "product_context": {"hs_code": product.hs_code, "name_en": product.name_en, "name_zh": product.name_zh} if product else None,
            "market_context": {"code": market.code, "name_en": market.name_en} if market else None,
            "draft_answer_from_platform_data": offline["answer"],
            "evidence": evidence,
            "citations": [{"title": c["title"], "source": c["source"], "detail": c["detail"]} for c in citations],
            "recent_conversation": (history or [])[-6:],
        }
        user_prompt = "Rewrite/complete the draft answer using ONLY this grounded material. Keep every number identical to the draft or evidence. Return JSON {\"answer\": \"...\"}.\n\n" + str(context)
        llm_result = chat_json(db, kind="assistant", system_prompt=SYSTEM_PROMPT, user_prompt=user_prompt, use_llm=use_llm)
        if llm_result is not None:
            text = llm_result["data"].get("answer")
            if isinstance(text, str) and text.strip():
                answer = text.strip()[:4000]
                mode = "llm"
                model = llm_result["model"]

    lang_key = "zh" if zh else "en"
    return {
        "answer": answer,
        "mode": mode,
        "model": model,
        "intent": intent,
        "citations": citations,
        "evidence": evidence,
        "suggestions": SUGGESTIONS[lang_key].get(intent, SUGGESTIONS[lang_key]["general"]),
        "limitations": limitations,
        "generated_at": now_iso(),
    }
