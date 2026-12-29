"""Professional PDF report generation (ReportLab + matplotlib charts) from a stored report JSON."""

from __future__ import annotations

import io
from typing import Any

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt
import numpy as np
from reportlab.lib import colors
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.cidfonts import UnicodeCIDFont
from reportlab.lib.enums import TA_LEFT
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import mm
from reportlab.platypus import Image as RLImage
from reportlab.platypus import KeepTogether, PageBreak, Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle

NAVY = colors.HexColor("#0f1e3d")
BLUE = colors.HexColor("#1d4ed8")
TEAL = colors.HexColor("#0d9488")
SLATE = colors.HexColor("#475569")
LIGHT = colors.HexColor("#eef2f7")
BORDER = colors.HexColor("#cbd5e1")
AMBER = colors.HexColor("#b45309")


def _fmt_usd(v: float | None) -> str:
    if v is None:
        return "n/a"
    if abs(v) >= 1e9:
        return f"US${v / 1e9:,.2f}B"
    if abs(v) >= 1e6:
        return f"US${v / 1e6:,.2f}M"
    return f"US${v:,.2f}"


CJK_FONT = "STSong-Light"
try:
    pdfmetrics.registerFont(UnicodeCIDFont(CJK_FONT))
    _CJK_OK = True
except Exception:  # pragma: no cover - font registration is best effort
    _CJK_OK = False


def _has_cjk(text: str) -> bool:
    return any("\u4e00" <= ch <= "\u9fff" or "\u0600" <= ch <= "\u06ff" for ch in str(text))


def _styles() -> dict[str, ParagraphStyle]:
    base = getSampleStyleSheet()
    styles = {
        "title": ParagraphStyle("title", parent=base["Title"], fontName="Helvetica-Bold", fontSize=20, leading=24, textColor=NAVY, alignment=TA_LEFT, spaceAfter=4),
        "subtitle": ParagraphStyle("subtitle", parent=base["Normal"], fontName="Helvetica", fontSize=9.5, leading=13, textColor=SLATE, spaceAfter=10),
        "h1": ParagraphStyle("h1", parent=base["Heading1"], fontName="Helvetica-Bold", fontSize=13.5, leading=17, textColor=NAVY, spaceBefore=10, spaceAfter=6),
        "h2": ParagraphStyle("h2", parent=base["Heading2"], fontName="Helvetica-Bold", fontSize=10.5, leading=14, textColor=BLUE, spaceBefore=6, spaceAfter=3),
        "body": ParagraphStyle("body", parent=base["Normal"], fontName="Helvetica", fontSize=9, leading=12.5, textColor=colors.HexColor("#1e293b"), spaceAfter=4),
        "bullet": ParagraphStyle("bullet", parent=base["Normal"], fontName="Helvetica", fontSize=9, leading=12.5, leftIndent=10, bulletIndent=2, textColor=colors.HexColor("#1e293b"), spaceAfter=2.5),
        "small": ParagraphStyle("small", parent=base["Normal"], fontName="Helvetica", fontSize=7.5, leading=10, textColor=SLATE),
        "cell": ParagraphStyle("cell", parent=base["Normal"], fontName="Helvetica", fontSize=7.8, leading=9.8, textColor=colors.HexColor("#1e293b")),
        "cellb": ParagraphStyle("cellb", parent=base["Normal"], fontName="Helvetica-Bold", fontSize=7.8, leading=9.8, textColor=NAVY),
        "subtitle": ParagraphStyle("subtitle2", parent=base["Normal"], fontName="Helvetica", fontSize=9.5, leading=13, textColor=SLATE, spaceAfter=10),
    }
    if _CJK_OK:
        for key in ("body", "bullet", "small", "cell", "cellb", "h2"):
            cjk = ParagraphStyle(f"{key}_cjk", parent=styles[key], fontName=CJK_FONT)
            styles[f"{key}_cjk"] = cjk
    return styles


def _p(escaped_html: str, st: dict[str, ParagraphStyle], key: str, **kwargs) -> Paragraph:
    style_key = f"{key}_cjk" if (_CJK_OK and _has_cjk(escaped_html) and f"{key}_cjk" in st) else key
    return Paragraph(escaped_html, st[style_key], **kwargs)


def _esc(text: Any) -> str:
    s = str(text if text is not None else "")
    return s.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")


def _table(data: list[list[Any]], col_widths: list[float], st: dict[str, ParagraphStyle], header: bool = True, zebra: bool = True) -> Table:
    rows = []
    for r_i, row in enumerate(data):
        rows.append([_p(_esc(c), st, "cellb" if (header and r_i == 0) else "cell") for c in row])
    t = Table(rows, colWidths=col_widths, repeatRows=1 if header else 0)
    cmds = [
        ("GRID", (0, 0), (-1, -1), 0.35, BORDER),
        ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
        ("LEFTPADDING", (0, 0), (-1, -1), 4),
        ("RIGHTPADDING", (0, 0), (-1, -1), 4),
        ("TOPPADDING", (0, 0), (-1, -1), 3),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 3),
    ]
    if header:
        cmds.append(("BACKGROUND", (0, 0), (-1, 0), LIGHT))
    if zebra:
        for i in range(1, len(rows)):
            if i % 2 == 0:
                cmds.append(("BACKGROUND", (0, i), (-1, i), colors.HexColor("#f8fafc")))
    t.setStyle(TableStyle(cmds))
    return t


def _forecast_chart(report: dict[str, Any]) -> RLImage | None:
    fc = report.get("forecast") or {}
    history = fc.get("history") or []
    forecast = fc.get("forecast") or []
    if not history or not forecast:
        return None
    try:
        plt.rcParams.update({"figure.dpi": 150, "font.size": 8, "axes.spines.top": False, "axes.spines.right": False})
        fig, ax = plt.subplots(figsize=(7.2, 2.9))
        hy = [p["year"] for p in history]
        hv = [p["value"] / 1e9 for p in history]
        fy = [p["year"] for p in forecast]
        fv = [p["value"] / 1e9 for p in forecast]
        lo = [p["lower"] / 1e9 for p in forecast]
        hi = [p["upper"] / 1e9 for p in forecast]
        ax.plot(hy, hv, color="#1d4ed8", marker="o", linewidth=1.8, markersize=3.5, label="Actual imports (UN Comtrade)")
        ax.plot([hy[-1]] + fy, [hv[-1]] + fv, color="#b45309", marker="s", linestyle="--", linewidth=1.6, markersize=3.5, label=f"Forecast — {fc.get('model_label', '')}")
        ax.fill_between([hy[-1]] + fy, [hv[-1]] + lo, [hv[-1]] + hi, color="#f59e0b", alpha=0.18, label="90% interval")
        bt = fc.get("backtest") or []
        if bt:
            ax.scatter([b["year"] for b in bt], [b["predicted"] / 1e9 for b in bt], color="#0d9488", marker="x", s=22, zorder=5, label="Backtest prediction")
        ax.set_xlabel("Year")
        yr_label = fc.get("country", {}).get("name_en", "")
        ax.set_ylabel("Imports (billion USD)")
        ax.set_title(f"Import demand — HS {fc.get('product', {}).get('hs_code', '')} in {yr_label}", color="#0f1e3d", fontsize=9, loc="left")
        ax.grid(alpha=0.25)
        ax.legend(frameon=False, fontsize=6.5, loc="upper left")
        fig.tight_layout()
        buf = io.BytesIO()
        fig.savefig(buf, format="png", bbox_inches="tight")
        plt.close(fig)
        buf.seek(0)
        return RLImage(buf, width=170 * mm, height=68 * mm)
    except Exception:
        return None


def _footer(canvas, doc) -> None:
    canvas.saveState()
    canvas.setFont("Helvetica", 7)
    canvas.setFillColor(SLATE)
    canvas.drawString(16 * mm, 10 * mm, "GlobalPilot AI — Team Newton, Yunnan University — business intelligence report")
    canvas.drawRightString(A4[0] - 16 * mm, 10 * mm, f"Page {doc.page}")
    canvas.setStrokeColor(BORDER)
    canvas.setLineWidth(0.4)
    canvas.line(16 * mm, 13 * mm, A4[0] - 16 * mm, 13 * mm)
    canvas.restoreState()


def build_report_pdf(report: dict[str, Any]) -> bytes:
    st = _styles()
    buf = io.BytesIO()
    doc = SimpleDocTemplate(
        buf, pagesize=A4, leftMargin=16 * mm, rightMargin=16 * mm, topMargin=15 * mm, bottomMargin=18 * mm,
        title=(report.get("title") or "GlobalPilot AI Report")[:120], author="GlobalPilot AI",
    )
    story: list[Any] = []
    W = A4[0] - 32 * mm

    title = report.get("title") or "GlobalPilot AI Report"
    product = report.get("product") or {}
    target = report.get("target_market") or {}
    story.append(_p(_esc(title), st, "title"))
    story.append(
        Paragraph(
            f"Generated {report.get('generated_at', '')} · Status: {report.get('status', '')} · HS {product.get('hs_code', '')} — {_esc(product.get('name_en', ''))} · "
            f"Lead market: {_esc(target.get('name_en', 'n/a'))} · GlobalPilot AI (Team Newton, Yunnan University)",
            st["subtitle"],
        )
    )

    # Executive summary
    story.append(_p("1. Executive Summary", st, "h1"))
    for b in report.get("executive_summary") or []:
        story.append(_p(_esc(b), st, "bullet", bulletText="•"))
    if not report.get("executive_summary"):
        story.append(_p("No executive summary is available for this report.", st, "body"))

    # Market analysis
    story.append(_p("2. Market Opportunity Analysis", st, "h1"))
    ma = report.get("market_analysis") or {}
    results = ma.get("results") or []
    weights = ma.get("weights") or {}
    if weights:
        story.append(_p("Effective weights: " + ", ".join(f"{k} {v:.0%}" for k, v in weights.items()) + ". Scores are relative to the compared market set (0–100).", st, "small"))
        story.append(Spacer(1, 3))
    if results:
        rows = [["Rank", "Market", "Score", "Grade", "Latest imports", "CAGR", "Latest YoY", "Top driver"]]
        for r in results[:15]:
            comps = r.get("components", {})
            top_driver = max(comps, key=lambda k: comps[k]["contribution"]) if comps else ""
            rows.append(
                [
                    r["rank"], f"{r['country_name']} ({r['country_code']})", f"{r['score']:.1f}", r["grade"],
                    f"{_fmt_usd(r['latest_imports_usd'])} ({r['latest_year']})",
                    f"{r['import_cagr_pct']:.1f}%" if r.get("import_cagr_pct") is not None else "n/a",
                    f"{r['latest_yoy_pct']:+.1f}%" if r.get("latest_yoy_pct") is not None else "n/a",
                    top_driver.replace("_", " "),
                ]
            )
        story.append(_table(rows, [10 * mm, 36 * mm, 13 * mm, 11 * mm, 30 * mm, 15 * mm, 17 * mm, 38 * mm], st))
        story.append(Spacer(1, 4))
        top = results[0]
        story.append(_p(f"Lead market — {_esc(top['country_name'])}: {_esc(top.get('explanation', ''))}", st, "body"))
        comps = top.get("components", {})
        crows = [["Component", "Raw value", "Normalized", "Weight", "Contribution", "Explanation"]]
        for key, c in comps.items():
            crows.append(
                [
                    key.replace("_", " "), f"{c['raw']:,.2f}" if isinstance(c.get("raw"), (int, float)) else "n/a",
                    f"{c['normalized']:.1f}", f"{c['weight']:.2f}", f"{c['contribution']:.2f}", c.get("explanation", ""),
                ]
            )
        story.append(_table(crows, [22 * mm, 22 * mm, 15 * mm, 11 * mm, 16 * mm, 64 * mm], st))
        if len(results) == 1:
            story.append(_p("Note: with a single compared market, min-max components normalize to 50 (neutral); scores are most meaningful when several markets are compared.", st, "small"))
    else:
        story.append(_p("No market scored successfully in this report.", st, "body"))
    if ma.get("excluded"):
        ex = "; ".join(f"{e['country_code']} ({e['reason']})" for e in ma["excluded"][:8])
        story.append(_p("Excluded markets: " + _esc(ex), st, "small"))

    # Forecast
    story.append(_p("3. Demand Forecast", st, "h1"))
    fc = report.get("forecast") or {}
    if fc.get("forecast"):
        story.append(_p(_esc(fc.get("interpretation", "")), st, "body"))
        chart = _forecast_chart(report)
        if chart is not None:
            story.append(chart)
        frows = [["Year", "Forecast (USD)", "Lower 90%", "Upper 90%"]]
        for p in fc["forecast"]:
            frows.append([p["year"], _fmt_usd(p["value"]), _fmt_usd(p["lower"]), _fmt_usd(p["upper"])])
        story.append(_table(frows, [22 * mm, 45 * mm, 45 * mm, 45 * mm], st))
        story.append(Spacer(1, 4))
        m = fc.get("metrics") or {}
        if m.get("wape_pct") is not None:
            story.append(_p(f"Model: {_esc(fc.get('model_label', ''))} · Held-out backtest: MAE {_fmt_usd(m.get('mae'))}, RMSE {_fmt_usd(m.get('rmse'))}, WAPE {m.get('wape_pct')}% (years 2022–2025, one-step-ahead).", st, "body"))
        comp_rows = [["Model", "Rank", "Backtest MAE", "Backtest RMSE", "Backtest WAPE", "Selected"]]
        for c in fc.get("model_comparison") or []:
            comp_rows.append(
                [
                    c["label"], c.get("rank") or "n/a", _fmt_usd(c.get("mae")) if c.get("mae") is not None else "n/a",
                    _fmt_usd(c.get("rmse")) if c.get("rmse") is not None else "n/a",
                    f"{c['wape_pct']}%" if c.get("wape_pct") is not None else "n/a", "Yes" if c.get("is_selected") else "",
                ]
            )
        story.append(_table(comp_rows, [50 * mm, 13 * mm, 27 * mm, 27 * mm, 23 * mm, 17 * mm], st))
        for lim in (fc.get("limitations") or [])[:4]:
            story.append(_p("• " + _esc(lim), st, "small"))
    else:
        story.append(_p("No forecast is available in this report.", st, "body"))

    # Trade intelligence
    story.append(_p("4. Trade Intelligence", st, "h1"))
    ti = report.get("trade_intelligence") or {}
    hs = ti.get("hs_mapping") or {}
    story.append(_p(f"HS mapping: HS {hs.get('hs_code', '')} — {_esc(hs.get('name_en', ''))}. Official tariff/nomenclature portals: " + "; ".join(f"{p['name']} ({p['url']})" for p in (hs.get("official_lookup") or [])[:3]) + ". GlobalPilot AI does not reproduce tariff rates or legal requirements.", st, "small"))
    if ti.get("top_importers"):
        irows = [["Top importer", "Imports (USD, tracked panel)", "Share"]] + [[f"{x['country_name']} ({x['country_code']})", _fmt_usd(x["value"]), f"{x['share_pct']}%"] for x in ti["top_importers"][:8]]
        story.append(Spacer(1, 3))
        story.append(_table(irows, [70 * mm, 55 * mm, 32 * mm], st))
    for c in ti.get("constraints") or []:
        story.append(_p("• " + _esc(c), st, "small"))

    # Competitors
    story.append(_p("5. Competitor Analysis", st, "h1"))
    comp = report.get("competitors") or {}
    if comp.get("count"):
        s = comp["stats"]
        story.append(_p(f"Dataset: {comp['count']} records ({comp['currency']}); median {s['median_price']:,.2f}, mean {s['mean_price']:,.2f}, range {s['min_price']:,.2f}–{s['max_price']:,.2f}; average rating {s['avg_rating'] if s['avg_rating'] is not None else 'n/a'}.", st, "body"))
        prows = [["Competitor", "Marketplace", "Price", "Index", "Tier", "Rating", "Reviews", "Value score", "Source"]]
        for p in comp.get("positioning", [])[:10]:
            prows.append(
                [
                    p["name"], p["marketplace"], f"{p['price']:,.2f}", f"{p['price_index']:.0f}", p["tier"],
                    f"{p['rating']:.2f}" if p.get("rating") is not None else "n/a",
                    f"{p['reviews_count']:,}" if p.get("reviews_count") is not None else "n/a",
                    f"{p['value_score']:.0f}" if p.get("value_score") is not None else "n/a",
                    "demo" if p.get("source_type") == "demo_sample" else "user",
                ]
            )
        story.append(_table(prows, [30 * mm, 19 * mm, 15 * mm, 11 * mm, 13 * mm, 12 * mm, 16 * mm, 15 * mm, 12 * mm], st))
        for o in (comp.get("opportunities") or [])[:4]:
            story.append(_p("• " + _esc(o), st, "small"))
        story.append(_p(_esc(comp.get("disclaimer", "")), st, "small"))
    else:
        story.append(_p("No competitor dataset was available for this report." + (" " + _esc(comp.get("disclaimer", "")) if comp.get("disclaimer") else ""), st, "body"))

    # Suppliers
    story.append(_p("6. Supplier Evaluation", st, "h1"))
    sup = report.get("suppliers") or {}
    if sup.get("results"):
        srows = [["Rank", "Supplier", "Score", "Grade", "Price (USD)", "Lead days", "On-time %", "Defect %", "Status / flags"]]
        for r in sup["results"]:
            c = r["components"]
            srows.append(
                [
                    r["rank"], r["name"], f"{r['total_score']:.1f}", r["grade"], f"{c['price']['raw_usd']:,.2f}", c["delivery"]["raw"],
                    f"{c['reliability']['raw']:.1f}" if c["reliability"]["raw"] is not None else "n/a",
                    f"{c['quality']['raw']:.2f}" if c["quality"]["raw"] is not None else "n/a",
                    ", ".join(r.get("flags") or []) or "none",
                ]
            )
        story.append(_table(srows, [9 * mm, 39 * mm, 11 * mm, 11 * mm, 17 * mm, 14 * mm, 15 * mm, 14 * mm, 37 * mm], st))
        story.append(_p(_esc(sup.get("disclaimer", "")), st, "small"))
    else:
        story.append(_p("No supplier dataset was available for this report.", st, "body"))

    # Profitability
    story.append(_p("7. Profitability Analysis", st, "h1"))
    prof = report.get("profitability") or {}
    if prof.get("per_unit"):
        pu = prof["per_unit"]
        cur = prof["currency"]
        prow = [["Item (per unit)", f"Value ({cur})"]]
        for label, key in [
            ("Selling price", "selling_price"), ("Product cost (converted from CNY)", "unit_cost_selling"), ("Freight", "freight"),
            ("Duty (assumption)", "duty"), ("Landed cost", "landed_cost"), ("Platform fee", "platform_fee"), ("Payment fee", "payment_fee"),
            ("Marketing", "marketing"), ("Other costs", "other_costs"), ("Total cost", "total_cost"), ("Profit", "profit"),
        ]:
            prow.append([label, f"{pu[key]:,.2f}"])
        prow.append(["Profit margin (%)", f"{pu['profit_margin_pct']:.2f}%"])
        prow.append(["ROI (%)", f"{pu['roi_pct']:.2f}%" if pu.get("roi_pct") is not None else "n/a"])
        prow.append(["Break-even price", f"{pu['break_even_price']:,.2f}" if pu.get("break_even_price") is not None else "n/a"])
        story.append(_table(prow, [95 * mm, 60 * mm], st))
        fr = prof.get("inputs", {}).get("exchange_rate")
        story.append(_p(f"FX used: 1 CNY = {fr} {cur} ({_esc(prof.get('inputs', {}).get('exchange_rate_source', ''))}). Monthly projection: {prof['monthly']['units']} units → revenue {cur} {prof['monthly']['revenue']:,.2f}, profit {cur} {prof['monthly']['profit']:,.2f}.", st, "small"))
        for w in prof.get("warnings") or []:
            story.append(_p("Warning: " + _esc(w), st, "small"))
        story.append(_p(_esc(prof.get("classification", {}).get("note", "")), st, "small"))
    else:
        story.append(_p(_esc(prof.get("message") or "Profitability was not provided in this report."), st, "body"))

    # Marketing
    story.append(_p("8. Localized Marketing", st, "h1"))
    mk = report.get("marketing") or {}
    ls = mk.get("listing") or {}
    if ls:
        story.append(_p(f"{_esc(mk.get('language_label', ''))} · {_esc(mk.get('channel', ''))} · {_esc(mk.get('tone', ''))} · mode: {_esc(mk.get('mode', ''))}", st, "small"))
        story.append(_p(_esc(ls.get("title", "")), st, "h2"))
        for b in (ls.get("bullet_points") or [])[:4]:
            story.append(_p("• " + _esc(b), st, "small"))
        story.append(_p("SEO keywords: " + _esc(", ".join((ls.get("seo_keywords") or [])[:10])), st, "small"))
        story.append(_p("Ad headline sample: " + _esc((ls.get("ad_headlines") or [""])[0]), st, "small"))
        story.append(_p(_esc(mk.get("disclaimer", "")), st, "small"))
    else:
        story.append(_p("No marketing copy was generated for this report.", st, "body"))

    # Recommendations
    story.append(_p("9. Recommendations", st, "h1"))
    for i, r in enumerate(report.get("recommendations") or [], start=1):
        story.append(_p(f"{i}. [{str(r.get('priority', '')).upper()}] {_esc(r.get('title', ''))}", st, "cellb"))
        story.append(_p(_esc(r.get("detail", "")), st, "body"))
        if r.get("basis"):
            story.append(_p("Basis: " + _esc("; ".join(r["basis"])), st, "small"))

    # Assumptions & limitations
    story.append(_p("10. Assumptions & Limitations", st, "h1"))
    for a in report.get("assumptions") or []:
        story.append(_p("• " + _esc(a), st, "small"))
    for lim in report.get("limitations") or []:
        story.append(_p("• " + _esc(lim), st, "small"))

    # Data sources
    story.append(_p("11. Data Sources", st, "h1"))
    for s in report.get("data_sources") or []:
        url = f" — {s.get('url')}" if s.get("url") else ""
        lic = f" [{s.get('license')}]" if s.get("license") else ""
        story.append(_p(f"• {_esc(s.get('name', ''))}{_esc(url)}{_esc(lic)}", st, "small"))

    story.append(Spacer(1, 8))
    story.append(_p("This report was generated deterministically by GlobalPilot AI from the cited public data sources, trained forecasting models and the assumptions stated above. It is decision support, not financial, legal or tax advice.", st, "small"))

    doc.build(story, onFirstPage=_footer, onLaterPages=_footer)
    return buf.getvalue()
