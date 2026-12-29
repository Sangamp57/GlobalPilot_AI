"use client";

import { useMemo } from "react";
import {
  AlertTriangle, BarChart3, BookOpen, Bot, CheckCircle2, Clock, Factory, Globe, Layers, Lightbulb, ListChecks, Megaphone,
  Package, ShieldCheck, Target, TrendingUp, Workflow,
} from "lucide-react";
import type { EChartsOption } from "echarts";
import { EChart, escapeHtml, tooltipStyle, useChartTokens } from "@/components/charts/EChart";
import { ForecastChart } from "@/components/charts/ForecastChart";
import { useI18n } from "@/components/providers";
import {
  Alert, Badge, Card, CardHeader, Collapsible, EmptyState, GradeBadge, ScoreBar, SourceList, TableWrap, Td, Th,
} from "@/components/ui";
import { fmtDateTime, fmtDuration, fmtInt, fmtMoney, fmtNumber, fmtPct, fmtScore, fmtUsd, pickName } from "@/lib/format";
import { cn } from "@/lib/utils";
import type {
  CompetitorAnalysis, Locale, ProfitabilityResponse, ReportResponse, SupplierEvaluation,
} from "@/lib/types";

type TFunc = ReturnType<typeof useI18n>["t"];

const VERIFY_TONE: Record<string, "amber" | "blue" | "green"> = { demo_sample: "amber", user_provided: "blue", document_verified: "green" };
const TIER_TONE: Record<string, "teal" | "blue" | "violet"> = { budget: "teal", mid: "blue", premium: "violet" };
const PRIORITY_TONE: Record<string, "red" | "amber" | "blue"> = { high: "red", medium: "amber", low: "blue" };
const RUN_TONE: Record<string, "green" | "amber" | "red"> = { completed: "green", skipped: "amber", failed: "red" };

function verifyLabel(status: string, t: TFunc): string {
  switch (status) {
    case "demo_sample":
      return t("sup.verify.demo_sample");
    case "user_provided":
      return t("sup.verify.user_provided");
    case "document_verified":
      return t("sup.verify.document_verified");
    default:
      return status.replaceAll("_", " ");
  }
}

function flagLabel(flag: string, t: TFunc): string {
  switch (flag) {
    case "demo_sample":
      return t("sup.flag.demo_sample");
    case "unverified_supplier":
      return t("sup.flag.unverified_supplier");
    case "missing_defect_rate":
      return t("sup.flag.missing_defect_rate");
    case "missing_on_time_rate":
      return t("sup.flag.missing_on_time_rate");
    default:
      return flag.replaceAll("_", " ");
  }
}

export function isStatusOnly<T extends object>(v: T): v is Extract<T, { status: string }> {
  return "status" in v && typeof (v as { status?: unknown }).status === "string";
}

/* ============================================================================ */

export function ReportView({ data, className }: { data: ReportResponse; className?: string }) {
  const { t, locale } = useI18n();
  const tokens = useChartTokens();
  const productName = pickName(locale, data.product.name_en, data.product.name_zh);
  const a = data.market_analysis;

  const marketOption = useMemo<EChartsOption>(() => {
    const rows = a.results.slice(0, 10);
    const colors = [tokens.palette[0], tokens.palette[1], tokens.palette[3], tokens.palette[4], tokens.palette[5] ?? tokens.palette[2]];
    return {
      backgroundColor: "transparent",
      grid: { left: 8, right: 36, top: 8, bottom: 6, containLabel: true },
      tooltip: {
        trigger: "axis",
        axisPointer: { type: "shadow", shadowStyle: { color: tokens.dark ? "rgba(255,255,255,0.04)" : "rgba(10,22,40,0.04)" } },
        ...tooltipStyle(tokens),
        formatter: (params: unknown) => {
          const p = (params as { dataIndex?: number }[])?.[0];
          const r = rows[p?.dataIndex ?? -1];
          if (!r) return "";
          return `<div style="font-weight:600;margin-bottom:2px">#${r.rank} ${escapeHtml(pickName(locale, r.country_name, r.name_zh))}</div><div>${escapeHtml(t("report.col.score"))}: <b>${escapeHtml(fmtScore(r.score))}</b> (${escapeHtml(t("report.col.grade"))} ${escapeHtml(r.grade)})</div><div>${escapeHtml(t("markets.col.imports"))}: <b>${escapeHtml(fmtUsd(r.latest_imports_usd, locale, 3))}</b></div>`;
        },
      },
      xAxis: {
        type: "category",
        data: rows.map((r) => pickName(locale, r.country_name, r.name_zh)),
        axisLine: { lineStyle: { color: tokens.axis } },
        axisTick: { show: false },
        axisLabel: { color: tokens.muted, fontSize: 10.5, interval: 0, rotate: 28, width: 84, overflow: "truncate" },
      },
      yAxis: {
        type: "value",
        max: 100,
        splitLine: { lineStyle: { color: tokens.split } },
        axisLabel: { color: tokens.muted, fontSize: 10.5 },
      },
      series: [
        {
          type: "bar",
          barMaxWidth: 30,
          data: rows.map((r, i) => ({ value: Math.round(r.score * 10) / 10, itemStyle: { color: colors[i % colors.length], borderRadius: [4, 4, 0, 0] } })),
          label: { show: true, position: "top", color: tokens.muted, fontSize: 10, formatter: (p: unknown) => fmtScore((p as { value: number }).value) },
        },
      ],
    };
  }, [a.results, tokens, t, locale]);

  const comp = data.competitors;
  const competitorOption = useMemo<EChartsOption>(() => {
    if (isStatusOnly(comp) || comp.positioning.length === 0) return {};
    const rows = [...comp.positioning].sort((x, y) => x.price_index - y.price_index);
    const tierColors: Record<string, string> = { budget: tokens.palette[1], mid: tokens.palette[0], premium: tokens.palette[5] ?? tokens.palette[4] };
    return {
      backgroundColor: "transparent",
      grid: { left: 8, right: 34, top: 8, bottom: 6, containLabel: true },
      tooltip: {
        trigger: "axis",
        axisPointer: { type: "shadow", shadowStyle: { color: tokens.dark ? "rgba(255,255,255,0.04)" : "rgba(10,22,40,0.04)" } },
        ...tooltipStyle(tokens),
        formatter: (params: unknown) => {
          const p = (params as { dataIndex?: number }[])?.[0];
          const r = rows[p?.dataIndex ?? -1];
          if (!r) return "";
          return `<div style="font-weight:600;margin-bottom:2px">${escapeHtml(r.name)}</div><div>${escapeHtml(r.marketplace)} · ${escapeHtml(fmtMoney(r.price, comp.currency, locale, 2))}</div><div>${escapeHtml(t("comp.col.index"))}: <b>${fmtNumber(r.price_index, 0)}</b></div>`;
        },
      },
      xAxis: { type: "value", splitLine: { lineStyle: { color: tokens.split } }, axisLabel: { color: tokens.muted, fontSize: 10.5 } },
      yAxis: {
        type: "category",
        data: rows.map((r) => r.name),
        axisLine: { lineStyle: { color: tokens.axis } },
        axisTick: { show: false },
        axisLabel: { color: tokens.muted, fontSize: 11, width: 110, overflow: "truncate" },
      },
      series: [
        {
          type: "bar",
          barMaxWidth: 20,
          data: rows.map((r) => ({ value: Math.round(r.price_index * 10) / 10, itemStyle: { color: tierColors[r.tier] ?? tokens.palette[0], borderRadius: [0, 4, 4, 0] } })),
          markLine: {
            silent: true,
            symbol: "none",
            lineStyle: { color: tokens.muted, type: "dashed", width: 1 },
            label: { color: tokens.muted, fontSize: 10, formatter: () => "100" },
            data: [{ xAxis: 100 }],
          },
        },
      ],
    };
  }, [comp, tokens, t, locale]);

  const sup = data.suppliers;
  const supplierOption = useMemo<EChartsOption>(() => {
    if (isStatusOnly(sup) || sup.results.length === 0) return {};
    const rows = [...sup.results].sort((x, y) => y.total_score - x.total_score);
    const keys = ["price", "delivery", "reliability", "quality"] as const;
    const colors = [tokens.palette[0], tokens.palette[1], tokens.palette[3], tokens.palette[4]];
    return {
      backgroundColor: "transparent",
      legend: { top: 0, right: 0, itemWidth: 10, itemHeight: 8, icon: "roundRect", textStyle: { color: tokens.muted, fontSize: 11 } },
      grid: { left: 8, right: 28, top: 34, bottom: 6, containLabel: true },
      tooltip: { trigger: "axis", axisPointer: { type: "shadow" }, ...tooltipStyle(tokens) },
      xAxis: { type: "value", max: 100, splitLine: { lineStyle: { color: tokens.split } }, axisLabel: { color: tokens.muted, fontSize: 10.5 } },
      yAxis: {
        type: "category",
        inverse: true,
        data: rows.map((r) => r.name),
        axisLine: { lineStyle: { color: tokens.axis } },
        axisTick: { show: false },
        axisLabel: { color: tokens.muted, fontSize: 11, width: 120, overflow: "truncate" },
      },
      series: keys.map((k, i) => ({
        name: t(`sup.weights.${k}` as "sup.weights.price"),
        type: "bar" as const,
        stack: "score",
        barMaxWidth: 24,
        itemStyle: { color: colors[i] },
        data: rows.map((r) => Math.round((r.components[k]?.contribution ?? 0) * 10) / 10),
      })),
    };
  }, [sup, tokens, t]);

  const prof = data.profitability;
  const profitOption = useMemo<EChartsOption>(() => {
    if (isStatusOnly(prof)) return {};
    const u = prof.per_unit;
    const items: { name: string; value: number; color: string }[] = [
      { name: t("profit.row.price"), value: u.selling_price, color: tokens.palette[0] },
      { name: t("profit.row.unitCost", { cny: fmtNumber(prof.inputs.unit_cost_cny, 2), rate: fmtNumber(prof.inputs.exchange_rate, 4) }), value: u.unit_cost_selling, color: tokens.palette[3] },
      { name: t("profit.row.freight"), value: u.freight, color: tokens.palette[3] },
      { name: t("profit.row.duty"), value: u.duty, color: tokens.palette[3] },
      { name: t("profit.row.platform"), value: u.platform_fee, color: tokens.palette[3] },
      { name: t("profit.row.payment"), value: u.payment_fee, color: tokens.palette[3] },
      { name: t("profit.row.marketing"), value: u.marketing, color: tokens.palette[3] },
      { name: t("profit.row.other"), value: u.other_costs, color: tokens.palette[3] },
      { name: t("profit.row.profit"), value: u.profit, color: u.profit >= 0 ? tokens.palette[1] : tokens.palette[4] },
    ].filter((i) => i.name === t("profit.row.price") || i.name === t("profit.row.profit") || Math.abs(i.value) > 1e-9);
    return {
      backgroundColor: "transparent",
      grid: { left: 8, right: 16, top: 20, bottom: 6, containLabel: true },
      tooltip: {
        trigger: "axis",
        axisPointer: { type: "shadow" },
        ...tooltipStyle(tokens),
        formatter: (params: unknown) => {
          const p = (params as { dataIndex?: number }[])?.[0];
          const it = items[p?.dataIndex ?? -1];
          if (!it) return "";
          return `<div style="font-weight:600;margin-bottom:2px">${escapeHtml(it.name)}</div><div><b>${escapeHtml(fmtMoney(it.value, prof.currency, locale, 2))}</b></div>`;
        },
      },
      xAxis: {
        type: "category",
        data: items.map((i) => i.name),
        axisLine: { lineStyle: { color: tokens.axis } },
        axisTick: { show: false },
        axisLabel: { color: tokens.muted, fontSize: 10, interval: 0, rotate: 30, width: 82, overflow: "truncate" },
      },
      yAxis: { type: "value", splitLine: { lineStyle: { color: tokens.split } }, axisLabel: { color: tokens.muted, fontSize: 10.5, formatter: (v: number) => (Math.abs(v) >= 1000 ? `${(v / 1000).toFixed(1)}K` : v.toFixed(0)) } },
      series: [
        {
          type: "bar",
          barMaxWidth: 32,
          data: items.map((i) => ({ value: Math.round(i.value * 100) / 100, itemStyle: { color: i.color, borderRadius: [4, 4, 0, 0] } })),
        },
      ],
    };
  }, [prof, tokens, t, locale]);

  return (
    <div className={cn("space-y-5", className)}>
      {/* ------------------------------ Header ------------------------------ */}
      <Card className="p-5 sm:p-6">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <Badge tone={data.status === "completed" ? "green" : "amber"} dot>
                {data.status === "completed" ? t("report.status.completed") : t("report.status.partial")}
              </Badge>
              {data.id != null ? (
                <Badge tone="blue">{t("report.savedBadge")} #{data.id}</Badge>
              ) : (
                <Badge tone="amber">{t("report.unsavedBadge")}</Badge>
              )}
            </div>
            <h2 className="mt-2.5 text-xl font-semibold tracking-tight text-fg sm:text-2xl">{data.title}</h2>
            <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[12.5px] text-muted">
              <span className="inline-flex items-center gap-1.5"><Package className="h-3.5 w-3.5" /> {productName} <span className="font-mono text-[11.5px]">HS {data.product.hs_code}</span></span>
              {data.target_market ? (
                <span className="inline-flex items-center gap-1.5"><Target className="h-3.5 w-3.5" /> {t("report.targetMarketLabel")}: <span className="font-medium text-fg-2">{pickName(locale, data.target_market.name_en, data.target_market.name_zh)} ({data.target_market.code})</span></span>
              ) : null}
              <span className="inline-flex items-center gap-1.5"><Clock className="h-3.5 w-3.5" /> {fmtDateTime(data.generated_at, locale)}</span>
            </div>
          </div>
        </div>

        <div className="mt-5 rounded-xl border border-border bg-surface-2 p-4 sm:p-5">
          <div className="flex items-center gap-2 text-[13px] font-semibold text-fg">
            <ListChecks className="h-4 w-4 text-primary" /> {t("report.execSummary")}
          </div>
          <ul className="mt-2.5 space-y-2">
            {data.executive_summary.map((line, i) => (
              <li key={i} className="flex gap-2.5 text-[13.5px] leading-6 text-fg-2">
                <span className="tnum mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-primary-soft text-[10.5px] font-semibold text-primary">{i + 1}</span>
                <span>{line}</span>
              </li>
            ))}
          </ul>
        </div>
      </Card>

      {/* ------------------------------ Market analysis ------------------------------ */}
      <section id="section-market">
        <Card className="overflow-hidden">
          <div className="p-5 pb-4">
            <CardHeader
              title={t("report.marketSection")}
              subtitle={t("markets.rankingSub", { n: a.results.length, y: a.window_years })}
              icon={<Globe className="h-4.5 w-4.5" />}
            />
          </div>
          {a.results.length === 0 ? (
            <EmptyState icon={<Globe className="h-5 w-5" />} title={t("markets.noResult")} />
          ) : (
            <>
              <div className="px-5 pb-2">
                <EChart option={marketOption} height={260} ariaLabel={t("report.marketSection")} />
              </div>
              <TableWrap>
                <thead>
                  <tr>
                    <Th className="w-14">{t("markets.col.rank")}</Th>
                    <Th>{t("markets.col.country")}</Th>
                    <Th align="right">{t("markets.col.imports")}</Th>
                    <Th align="right">{t("markets.col.cagr")}</Th>
                    <Th align="right">{t("markets.col.yoy")}</Th>
                    <Th align="right">{t("markets.col.score")}</Th>
                    <Th align="center">{t("markets.col.grade")}</Th>
                  </tr>
                </thead>
                <tbody>
                  {a.results.slice(0, 10).map((r) => (
                    <tr key={r.country_code} className={cn("transition-colors hover:bg-surface-2", r.rank === 1 && "bg-primary-soft/30")}>
                      <Td className="tnum font-semibold text-muted">{r.rank}</Td>
                      <Td>
                        <div className="font-semibold text-fg">{pickName(locale, r.country_name, r.name_zh)}</div>
                        <div className="mt-0.5 font-mono text-[11px] text-muted">{r.country_code} · {r.latest_year}</div>
                      </Td>
                      <Td align="right" className="tnum">{fmtUsd(r.latest_imports_usd, locale, 3)}</Td>
                      <Td align="right" className={cn("tnum", r.import_cagr_pct != null && r.import_cagr_pct >= 0 ? "text-accent" : "text-fg-2")}>{r.import_cagr_pct != null ? fmtPct(r.import_cagr_pct, 1) : "—"}</Td>
                      <Td align="right" className={cn("tnum", r.latest_yoy_pct != null && r.latest_yoy_pct >= 0 ? "text-accent" : "text-fg-2")}>{r.latest_yoy_pct != null ? fmtPct(r.latest_yoy_pct, 1) : "—"}</Td>
                      <Td align="right" className="tnum font-semibold text-fg">{fmtScore(r.score)}</Td>
                      <Td align="center"><GradeBadge grade={r.grade} /></Td>
                    </tr>
                  ))}
                </tbody>
              </TableWrap>
            </>
          )}
          {a.excluded.length > 0 ? (
            <div className="p-5 pt-4">
              <Alert tone="warn" className="text-xs">
                <div className="font-semibold">{t("markets.excluded", { n: a.excluded.length })}</div>
                <div className="mt-0.5">{t("markets.excludedHint")} {a.excluded.map((e) => `${e.country_code} (${e.reason})`).join("; ")}</div>
              </Alert>
            </div>
          ) : null}
          <div className="p-5 pt-4">
            <Collapsible title={t("common.methodology")}>
              <p className="text-[12.5px] leading-6 text-muted">{a.methodology}</p>
              <p className="mt-2 text-xs text-muted">{t("report.marketTableHint")}</p>
            </Collapsible>
          </div>
        </Card>
      </section>

      {/* ------------------------------ Forecast ------------------------------ */}
      <section id="section-forecast">
        <Card className="p-5">
          <CardHeader
            title={t("report.forecastSection")}
            subtitle={`${data.forecast.country.name_en} · ${data.forecast.model_label}`}
            icon={<TrendingUp className="h-4.5 w-4.5" />}
            action={<Badge tone="neutral">{t("report.forecastModelUsed")}: {data.forecast.model_label}</Badge>}
          />
          <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <MiniStat label={t("report.forecastModelUsed")} value={data.forecast.model_label} />
            <MiniStat label={t("forecast.metrics.wape")} value={data.forecast.metrics.wape_pct != null ? `${fmtNumber(data.forecast.metrics.wape_pct, 1)}%` : "—"} />
            <MiniStat label={t("forecast.metrics.mae")} value={data.forecast.metrics.mae != null ? fmtUsd(data.forecast.metrics.mae, locale, 3) : "—"} />
            <MiniStat label={t("forecast.metrics.rmse")} value={data.forecast.metrics.rmse != null ? fmtUsd(data.forecast.metrics.rmse, locale, 3) : "—"} />
          </div>
          <div className="mt-3">
            <ForecastChart data={data.forecast} height={320} />
          </div>
          <div className="mt-3 overflow-x-auto rounded-lg border border-border">
            <TableWrap>
              <thead>
                <tr>
                  <Th>{t("report.col.year")}</Th>
                  <Th align="right">{t("report.col.forecast")}</Th>
                  <Th align="right">{t("report.col.lower")}</Th>
                  <Th align="right">{t("report.col.upper")}</Th>
                </tr>
              </thead>
              <tbody>
                {data.forecast.forecast.map((f) => (
                  <tr key={f.year}>
                    <Td className="tnum font-semibold text-fg">{f.year}</Td>
                    <Td align="right" className="tnum font-semibold text-fg">{fmtUsd(f.value, locale, 3)}</Td>
                    <Td align="right" className="tnum text-muted">{fmtUsd(f.lower, locale, 3)}</Td>
                    <Td align="right" className="tnum text-muted">{fmtUsd(f.upper, locale, 3)}</Td>
                  </tr>
                ))}
              </tbody>
            </TableWrap>
          </div>
          <div className="mt-4 grid gap-4 lg:grid-cols-2">
            <div className="rounded-lg border border-border bg-surface-2 p-4">
              <div className="text-xs font-semibold tracking-wide text-muted uppercase">{t("forecast.interpretation")}</div>
              <p className="mt-1.5 text-[13px] leading-6 text-fg-2">{data.forecast.interpretation}</p>
            </div>
            <div className="rounded-lg border border-warn/30 bg-warn-soft p-4">
              <div className="text-xs font-semibold tracking-wide text-warn uppercase">{t("common.limitations")}</div>
              <ul className="mt-1.5 space-y-1 text-[12.5px] leading-5 text-fg-2">
                {data.forecast.limitations.map((l, i) => <li key={i}>• {l}</li>)}
              </ul>
            </div>
          </div>
          <div className="mt-4">
            <Collapsible title={`${t("forecast.backtest")} · ${data.forecast.backtest.length}`}>
              {data.forecast.backtest.length === 0 ? (
                <p className="text-xs text-muted">{t("forecast.backtest.empty")}</p>
              ) : (
                <div className="overflow-x-auto rounded-lg border border-border">
                  <TableWrap>
                    <thead>
                      <tr>
                        <Th>{t("forecast.backtest.year")}</Th>
                        <Th align="right">{t("forecast.backtest.actual")}</Th>
                        <Th align="right">{t("forecast.backtest.predicted")}</Th>
                        <Th align="right">{t("forecast.backtest.error")}</Th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.forecast.backtest.map((b) => {
                        const err = b.actual !== 0 ? ((b.predicted - b.actual) / b.actual) * 100 : null;
                        return (
                          <tr key={b.year}>
                            <Td className="tnum">{b.year}</Td>
                            <Td align="right" className="tnum">{fmtUsd(b.actual, locale, 3)}</Td>
                            <Td align="right" className="tnum">{fmtUsd(b.predicted, locale, 3)}</Td>
                            <Td align="right" className="tnum">{err != null ? `${fmtNumber(err, 1)}%` : "—"}</Td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </TableWrap>
                </div>
              )}
            </Collapsible>
          </div>
        </Card>
      </section>

      {/* ------------------------------ Trade intelligence ------------------------------ */}
      <section id="section-trade">
        <Card className="overflow-hidden">
          <div className="p-5 pb-4">
            <CardHeader title={t("report.tradeSection")} subtitle={data.trade_intelligence.hs_mapping.hs_code} icon={<Layers className="h-4.5 w-4.5" />} />
          </div>
          <div className="grid gap-5 p-5 pt-0 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
            <div className="rounded-lg border border-border bg-surface-2 p-4">
              <div className="text-xs font-semibold tracking-wide text-muted uppercase">{t("report.hsMapping")}</div>
              <div className="mt-1.5 font-mono text-lg font-semibold text-fg">HS {data.trade_intelligence.hs_mapping.hs_code}</div>
              <div className="mt-0.5 text-[13px] text-fg-2">
                {data.trade_intelligence.hs_mapping.name_en}
                {data.trade_intelligence.hs_mapping.name_zh ? <span className="block text-muted">{data.trade_intelligence.hs_mapping.name_zh}</span> : null}
              </div>
              {data.trade_intelligence.hs_mapping.official_lookup.length > 0 ? (
                <div className="mt-3">
                  <div className="mb-1.5 text-[11.5px] font-semibold tracking-wide text-muted uppercase">{t("report.officialLookups")}</div>
                  <ul className="space-y-1.5">
                    {data.trade_intelligence.hs_mapping.official_lookup.map((l, i) => (
                      <li key={i}>
                        <a href={l.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-[12.5px] font-medium text-primary hover:underline">
                          {l.name} ↗
                        </a>
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}
            </div>
            <div>
              <div className="mb-2 text-xs font-semibold tracking-wide text-muted uppercase">{t("report.topImporters")}</div>
              {data.trade_intelligence.top_importers.length === 0 ? (
                <EmptyState icon={<Layers className="h-5 w-5" />} title={t("common.empty")} className="py-6" />
              ) : (
                <div className="overflow-x-auto rounded-lg border border-border">
                  <TableWrap>
                    <thead>
                      <tr>
                        <Th>{t("markets.col.rank")}</Th>
                        <Th>{t("common.country")}</Th>
                        <Th align="right">{t("report.col.value")}</Th>
                        <Th align="right">{t("report.col.share")}</Th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.trade_intelligence.top_importers.slice(0, 10).map((im, i) => (
                        <tr key={im.country_code}>
                          <Td className="tnum text-muted">{i + 1}</Td>
                          <Td>
                            <span className="font-medium text-fg">{im.country_name}</span>
                            <span className="ml-1.5 font-mono text-[11px] text-muted">{im.country_code}</span>
                          </Td>
                          <Td align="right" className="tnum">{fmtUsd(im.value, locale, 3)}</Td>
                          <Td align="right" className="tnum">{fmtPct(im.share_pct, 1)}</Td>
                        </tr>
                      ))}
                    </tbody>
                  </TableWrap>
                </div>
              )}
            </div>
          </div>
          {data.trade_intelligence.constraints.length > 0 || data.trade_intelligence.notes.length > 0 ? (
            <div className="grid gap-4 border-t border-border p-5 lg:grid-cols-2">
              {data.trade_intelligence.constraints.length > 0 ? (
                <div>
                  <div className="text-xs font-semibold tracking-wide text-warn uppercase">{t("report.constraints")}</div>
                  <ul className="mt-2 space-y-1.5">
                    {data.trade_intelligence.constraints.map((c, i) => (
                      <li key={i} className="flex gap-2 text-[12.5px] leading-5 text-fg-2"><AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-warn" /><span>{c}</span></li>
                    ))}
                  </ul>
                </div>
              ) : null}
              {data.trade_intelligence.notes.length > 0 ? (
                <div>
                  <div className="text-xs font-semibold tracking-wide text-muted uppercase">{t("report.tradeNotes")}</div>
                  <ul className="mt-2 space-y-1 text-[12.5px] leading-5 text-fg-2">
                    {data.trade_intelligence.notes.map((n, i) => <li key={i}>• {n}</li>)}
                  </ul>
                </div>
              ) : null}
            </div>
          ) : null}
        </Card>
      </section>

      {/* ------------------------------ Competitors ------------------------------ */}
      <section id="section-competitors">
        <Card className="overflow-hidden">
          <div className="p-5 pb-4">
            <CardHeader title={t("report.competitorsSection")} icon={<Target className="h-4.5 w-4.5" />} />
          </div>
          {isStatusOnly(comp) ? (
            <div className="p-5 pt-0">
              {comp.status === "no_data" ? (
                <Alert tone="info">{comp.disclaimer || t("report.noData")}</Alert>
              ) : (
                <Alert tone="info">{t("report.notProvided")}</Alert>
              )}
            </div>
          ) : (
            <CompetitorReportSection data={comp} option={competitorOption} t={t} locale={locale} />
          )}
        </Card>
      </section>

      {/* ------------------------------ Suppliers ------------------------------ */}
      <section id="section-suppliers">
        <Card className="overflow-hidden">
          <div className="p-5 pb-4">
            <CardHeader title={t("report.suppliersSection")} icon={<Factory className="h-4.5 w-4.5" />} />
          </div>
          {isStatusOnly(sup) ? (
            <div className="p-5 pt-0">
              {sup.status === "no_data" ? (
                <Alert tone="info">{sup.disclaimer || t("report.noData")}</Alert>
              ) : (
                <Alert tone="info">{t("report.notProvided")}</Alert>
              )}
            </div>
          ) : (
            <SupplierReportSection data={sup} option={supplierOption} t={t} />
          )}
        </Card>
      </section>

      {/* ------------------------------ Profitability ------------------------------ */}
      <section id="section-profitability">
        <Card className="overflow-hidden">
          <div className="p-5 pb-4">
            <CardHeader title={t("report.profitSection")} icon={<BarChart3 className="h-4.5 w-4.5" />} />
          </div>
          {isStatusOnly(prof) ? (
            <div className="p-5 pt-0">
              <Alert tone="info">{prof.status === "not_provided" && "message" in prof && prof.message ? prof.message : t("report.notProvided")}</Alert>
            </div>
          ) : (
            <ProfitReportSection data={prof} option={profitOption} t={t} locale={locale} />
          )}
        </Card>
      </section>

      {/* ------------------------------ Marketing ------------------------------ */}
      <section id="section-marketing">
        <Card className="p-5">
          <CardHeader
            title={t("report.marketingSection")}
            subtitle={`${data.marketing.language_label} · ${data.marketing.channel} · ${data.marketing.tone}`}
            icon={<Megaphone className="h-4.5 w-4.5" />}
            action={
              <Badge tone={data.marketing.mode === "llm" ? "violet" : "blue"} dot>
                {data.marketing.mode === "llm" ? t("common.llm") : t("common.offline")}
              </Badge>
            }
          />
          <MarketingReportSection data={data.marketing} t={t} />
        </Card>
      </section>

      {/* ------------------------------ Research assistant ------------------------------ */}
      {data.research_assistant ? (
        <section id="section-research">
          <Card className="p-5">
            <CardHeader title={t("report.researchSection")} subtitle={data.research_assistant.question} icon={<Bot className="h-4.5 w-4.5" />} />
            <div className="mt-3 rounded-xl border border-border bg-surface-2 p-4 text-[13.5px] leading-7 whitespace-pre-line text-fg">
              {data.research_assistant.answer}
            </div>
            {data.research_assistant.citations.length > 0 ? (
              <div className="mt-4">
                <div className="mb-2 flex items-center gap-1.5 text-xs font-semibold tracking-wide text-muted uppercase"><BookOpen className="h-3.5 w-3.5" /> {t("asst.citations")}</div>
                <ul className="grid gap-2 sm:grid-cols-2">
                  {data.research_assistant.citations.map((c, i) => (
                    <li key={i} className="rounded-lg border border-border bg-surface p-3 text-[12.5px] leading-5">
                      <div className="font-semibold text-fg">{c.title}</div>
                      <div className="text-[11.5px] text-muted">{c.source}{c.detail ? ` — ${c.detail}` : ""}</div>
                      {c.url ? <a href={c.url} target="_blank" rel="noopener noreferrer" className="mt-0.5 inline-block text-[11.5px] font-medium text-primary hover:underline">{t("asst.openCitation")} ↗</a> : null}
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
          </Card>
        </section>
      ) : null}

      {/* ------------------------------ Recommendations ------------------------------ */}
      <section id="section-recommendations">
        <Card className="p-5">
          <CardHeader title={t("report.recommendations")} icon={<Lightbulb className="h-4.5 w-4.5" />} />
          {data.recommendations.length === 0 ? (
            <EmptyState icon={<Lightbulb className="h-5 w-5" />} title={t("report.recommendationsEmpty")} className="py-6" />
          ) : (
            <div className="mt-3 grid gap-3 lg:grid-cols-2">
              {data.recommendations.map((r, i) => (
                <div key={i} className="rounded-xl border border-border bg-surface-2 p-4">
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="text-[14px] font-semibold text-fg">{r.title}</h3>
                    <Badge tone={PRIORITY_TONE[r.priority] ?? "neutral"}>{t(`report.priority.${r.priority}` as "report.priority.medium")}</Badge>
                  </div>
                  <p className="mt-1.5 text-[13px] leading-6 text-fg-2">{r.detail}</p>
                  {r.basis.length > 0 ? (
                    <div className="mt-2.5 border-t border-border pt-2">
                      <div className="text-[10.5px] font-semibold tracking-wide text-muted uppercase">{t("report.basis")}</div>
                      <ul className="mt-1 space-y-0.5 text-[11.5px] leading-5 text-muted">
                        {r.basis.map((b, j) => <li key={j}>• {b}</li>)}
                      </ul>
                    </div>
                  ) : null}
                </div>
              ))}
            </div>
          )}
        </Card>
      </section>

      {/* ------------------------------ Agent runs ------------------------------ */}
      <section id="section-agents">
        <Card className="overflow-hidden">
          <div className="p-5 pb-4">
            <CardHeader title={t("report.agentRuns")} subtitle={`${data.agent_runs.length} · ${t("report.agentRuns")}`} icon={<Workflow className="h-4.5 w-4.5" />} />
          </div>
          <TableWrap>
            <thead>
              <tr>
                <Th>{t("report.agent")}</Th>
                <Th>{t("report.agentStatus")}</Th>
                <Th align="right">{t("report.agentDuration")}</Th>
                <Th>{t("report.agentSummary")}</Th>
                <Th>{t("report.agentSources")}</Th>
              </tr>
            </thead>
            <tbody>
              {data.agent_runs.map((run, i) => (
                <tr key={`${run.agent_key}-${i}`}>
                  <Td>
                    <div className="font-semibold text-fg">{run.agent_name}</div>
                    <div className="mt-0.5 font-mono text-[11px] text-muted">{run.agent_key}</div>
                  </Td>
                  <Td>
                    <Badge tone={RUN_TONE[run.status] ?? "neutral"} dot>{t(`report.run.${run.status}` as "report.run.completed")}</Badge>
                    {run.error ? <div className="mt-1 max-w-xs text-[11px] leading-4 text-danger">{run.error}</div> : null}
                  </Td>
                  <Td align="right" className="tnum whitespace-nowrap">{fmtDuration(run.duration_ms)}</Td>
                  <Td className="max-w-md text-[12.5px] leading-5">{run.summary}</Td>
                  <Td className="max-w-56 text-[11.5px] leading-5 text-muted">{run.data_sources.length ? run.data_sources.join(", ") : "—"}</Td>
                </tr>
              ))}
            </tbody>
          </TableWrap>
        </Card>
      </section>

      {/* ------------------------------ Assumptions, limitations, sources ------------------------------ */}
      <div className="grid gap-5 lg:grid-cols-2">
        <Card className="p-5">
          <CardHeader title={t("report.assumptions")} icon={<ShieldCheck className="h-4.5 w-4.5" />} />
          <ul className="mt-3 space-y-2">
            {data.assumptions.map((x, i) => (
              <li key={i} className="flex gap-2.5 text-[13px] leading-6 text-fg-2">
                <span className="mt-2 h-1 w-1 shrink-0 rounded-full bg-primary" aria-hidden />
                <span>{x}</span>
              </li>
            ))}
          </ul>
        </Card>
        <Card className="p-5">
          <CardHeader title={t("report.limitations")} icon={<AlertTriangle className="h-4.5 w-4.5" />} />
          <ul className="mt-3 space-y-2">
            {data.limitations.map((x, i) => (
              <li key={i} className="flex gap-2.5 text-[13px] leading-6 text-fg-2">
                <AlertTriangle className="mt-1 h-3.5 w-3.5 shrink-0 text-warn" />
                <span>{x}</span>
              </li>
            ))}
          </ul>
        </Card>
      </div>
      <Card className="p-5">
        <CardHeader title={t("report.sources")} icon={<BookOpen className="h-4.5 w-4.5" />} />
        <div className="mt-3">
          <SourceList sources={data.data_sources} />
        </div>
      </Card>
    </div>
  );
}

/* ------------------------------ Small helpers ------------------------------ */

function MiniStat({ label, value, tone }: { label: string; value: string; tone?: "pos" | "neg" }) {
  return (
    <div className="rounded-lg border border-border bg-surface-2 px-3.5 py-2.5">
      <div className="text-[11px] font-medium tracking-wide text-muted uppercase">{label}</div>
      <div className={cn("tnum mt-0.5 truncate text-[15px] font-semibold", tone === "pos" ? "text-success" : tone === "neg" ? "text-danger" : "text-fg")}>{value}</div>
    </div>
  );
}

/* ------------------------------ Competitors ------------------------------ */

function CompetitorReportSection({ data, option, t, locale }: { data: CompetitorAnalysis; option: EChartsOption; t: TFunc; locale: Locale }) {
  const cur = data.currency;
  const money = (v: number | null | undefined, digits = 2) => (v == null ? "—" : fmtMoney(v, cur, locale, digits));
  if (data.count === 0) {
    return (
      <div className="p-5 pt-0">
        <Alert tone="info">{data.disclaimer}</Alert>
      </div>
    );
  }
  return (
    <>
      <div className="grid gap-3 px-5 pb-4 sm:grid-cols-2 xl:grid-cols-4">
        <MiniStat label={t("comp.stats.count")} value={fmtInt(data.count, locale)} />
        <MiniStat label={t("comp.stats.median")} value={money(data.stats.median_price)} />
        <MiniStat label={t("comp.stats.mean")} value={money(data.stats.mean_price)} />
        <MiniStat label={t("comp.stats.range")} value={`${money(data.stats.min_price)} – ${money(data.stats.max_price)}`} />
        <MiniStat label={t("comp.stats.rating")} value={data.stats.avg_rating != null ? `${fmtNumber(data.stats.avg_rating, 2)} / 5` : "—"} />
        <MiniStat label={t("comp.col.reviews")} value={data.stats.avg_reviews != null ? fmtInt(data.stats.avg_reviews, locale) : "—"} />
        <MiniStat label={t("comp.stats.sales")} value={data.stats.total_monthly_sales != null ? fmtInt(data.stats.total_monthly_sales, locale) : "—"} />
        <MiniStat label={t("comp.col.index")} value={`${t("comp.chart.median")} = 100`} />
      </div>
      <div className="grid gap-5 px-5 pb-4 xl:grid-cols-[minmax(0,360px)_1fr]">
        <div className="overflow-x-auto rounded-lg border border-border">
          <TableWrap>
            <thead>
              <tr>
                <Th>{t("comp.bands.band")}</Th>
                <Th align="right">{t("comp.bands.count")}</Th>
                <Th align="right">{t("comp.bands.share")}</Th>
              </tr>
            </thead>
            <tbody>
              {data.price_bands.map((b) => (
                <tr key={b.band}>
                  <Td><Badge tone={TIER_TONE[b.band] ?? "neutral"}>{t(`comp.band.${b.band}` as "comp.band.budget")}</Badge></Td>
                  <Td align="right" className="tnum">{b.count}</Td>
                  <Td align="right" className="tnum font-semibold text-fg">{fmtNumber(b.share_pct, 1)}%</Td>
                </tr>
              ))}
            </tbody>
          </TableWrap>
        </div>
        <div>
          <div className="mb-1 text-xs font-semibold tracking-wide text-muted uppercase">{t("comp.chart.position")}</div>
          <EChart option={option} height={Math.max(200, Math.min(420, data.positioning.length * 30 + 50))} ariaLabel={t("comp.chart.position")} />
        </div>
      </div>
      <TableWrap>
        <thead>
          <tr>
            <Th>{t("comp.col.name")}</Th>
            <Th>{t("comp.col.marketplace")}</Th>
            <Th align="right">{t("comp.col.price")}</Th>
            <Th align="right">{t("comp.col.index")}</Th>
            <Th align="center">{t("comp.col.tier")}</Th>
            <Th align="right">{t("comp.col.rating")}</Th>
            <Th align="right">{t("comp.col.sales")}</Th>
            <Th align="right">{t("comp.col.value")}</Th>
            <Th>{t("comp.col.source")}</Th>
          </tr>
        </thead>
        <tbody>
          {data.positioning.map((p) => (
            <tr key={p.competitor_id}>
              <Td className="font-semibold text-fg">{p.name}</Td>
              <Td>{p.marketplace}</Td>
              <Td align="right" className="tnum font-semibold text-fg">{fmtMoney(p.price, cur, locale, 2)}</Td>
              <Td align="right" className="tnum">{fmtNumber(p.price_index, 0)}</Td>
              <Td align="center"><Badge tone={TIER_TONE[p.tier] ?? "neutral"}>{t(`comp.band.${p.tier}` as "comp.band.budget")}</Badge></Td>
              <Td align="right" className="tnum">{p.rating != null ? fmtNumber(p.rating, 1) : "—"}</Td>
              <Td align="right" className="tnum">{p.monthly_sales != null ? fmtInt(p.monthly_sales, locale) : "—"}</Td>
              <Td align="right" className="tnum">{p.value_score != null ? fmtScore(p.value_score, 0) : "—"}</Td>
              <Td>{p.source_type === "demo_sample" ? <Badge tone="amber" dot>{t("common.demo")}</Badge> : <Badge tone="blue" dot>{t("common.userData")}</Badge>}</Td>
            </tr>
          ))}
        </tbody>
      </TableWrap>
      {data.opportunities.length > 0 ? (
        <div className="p-5">
          <div className="mb-2 flex items-center gap-1.5 text-xs font-semibold tracking-wide text-muted uppercase"><Lightbulb className="h-3.5 w-3.5" /> {t("comp.opportunities")}</div>
          <ul className="space-y-2">
            {data.opportunities.map((o, i) => (
              <li key={i} className="flex gap-2.5 text-[13px] leading-6 text-fg-2"><CheckCircle2 className="mt-1 h-4 w-4 shrink-0 text-accent" /><span>{o}</span></li>
            ))}
          </ul>
        </div>
      ) : null}
      <div className="border-t border-border p-5">
        <div className="rounded-lg border border-warn/30 bg-warn-soft px-3.5 py-3 text-[12.5px] leading-6 text-fg-2">
          <span className="font-semibold text-warn">{t("common.disclaimer")}:</span> {data.disclaimer}
        </div>
        {data.sources.length > 0 ? (
          <div className="mt-3"><SourceList sources={data.sources} /></div>
        ) : null}
      </div>
    </>
  );
}

/* ------------------------------ Suppliers ------------------------------ */

function SupplierReportSection({ data, option, t }: { data: SupplierEvaluation; option: EChartsOption; t: TFunc }) {
  if (data.results.length === 0) {
    return (
      <div className="p-5 pt-0">
        <Alert tone="info">{data.disclaimer}</Alert>
      </div>
    );
  }
  return (
    <>
      <TableWrap>
        <thead>
          <tr>
            <Th className="w-12">{t("sup.col.rank")}</Th>
            <Th>{t("sup.col.name")}</Th>
            <Th className="min-w-36">{t("sup.col.score")}</Th>
            <Th align="center">{t("sup.col.grade")}</Th>
            <Th>{t("sup.col.status")}</Th>
            <Th>{t("sup.col.flags")}</Th>
          </tr>
        </thead>
        <tbody>
          {data.results.map((r) => (
            <tr key={r.supplier_id}>
              <Td className="tnum font-semibold text-muted">#{r.rank}</Td>
              <Td>
                <div className="font-semibold text-fg">{r.name}</div>
                {r.country_code ? <div className="mt-0.5 font-mono text-[11px] text-muted">{r.country_code}</div> : null}
              </Td>
              <Td>
                <div className="flex items-center gap-2">
                  <span className="tnum w-10 font-semibold text-fg">{fmtScore(r.total_score)}</span>
                  <ScoreBar value={r.total_score} tone={r.total_score >= 80 ? "green" : r.total_score >= 65 ? "blue" : r.total_score >= 50 ? "amber" : "red"} className="min-w-12 flex-1" />
                </div>
              </Td>
              <Td align="center"><GradeBadge grade={r.grade} /></Td>
              <Td><Badge tone={VERIFY_TONE[r.verification_status] ?? "neutral"} dot>{verifyLabel(r.verification_status, t)}</Badge></Td>
              <Td>
                {r.flags.length === 0 ? (
                  <span className="text-xs text-muted">—</span>
                ) : (
                  <div className="flex flex-wrap gap-1">
                    {r.flags.map((f) => (
                      <Badge key={f} tone={f === "demo_sample" ? "amber" : f === "unverified_supplier" ? "violet" : "neutral"}>{flagLabel(f, t)}</Badge>
                    ))}
                  </div>
                )}
              </Td>
            </tr>
          ))}
        </tbody>
      </TableWrap>
      <div className="p-5">
        <div className="mb-2 text-xs font-semibold tracking-wide text-muted uppercase">{t("sup.chart.title")}</div>
        <EChart option={option} height={Math.max(220, data.results.length * 44 + 80)} ariaLabel={t("sup.chart.title")} />
      </div>
      <div className="grid gap-5 border-t border-border p-5 lg:grid-cols-2">
        <div>
          <div className="mb-2 flex items-center gap-1.5 text-xs font-semibold tracking-wide text-muted uppercase"><ShieldCheck className="h-3.5 w-3.5" /> {t("sup.assumptions")}</div>
          <ul className="space-y-1.5">
            {data.assumptions.map((x, i) => (
              <li key={i} className="flex gap-2 text-[12.5px] leading-5 text-fg-2"><span className="mt-2 h-1 w-1 shrink-0 rounded-full bg-primary" aria-hidden /><span>{x}</span></li>
            ))}
          </ul>
          <div className="mt-3 rounded-lg border border-warn/30 bg-warn-soft px-3.5 py-2.5 text-[12.5px] leading-5 text-fg-2">
            <span className="font-semibold text-warn">{t("common.disclaimer")}:</span> {data.disclaimer}
          </div>
          {data.sources.length > 0 ? <div className="mt-3"><SourceList sources={data.sources} /></div> : null}
        </div>
        <div>
          <div className="mb-2 text-xs font-semibold tracking-wide text-muted uppercase">{t("sup.evidence")}</div>
          {data.evidence.length === 0 ? (
            <p className="text-xs text-muted">{t("common.empty")}</p>
          ) : (
            <div className="overflow-x-auto rounded-lg border border-border">
              <TableWrap>
                <thead>
                  <tr>
                    <Th>{t("comp.evidence.label")}</Th>
                    <Th align="right">{t("comp.evidence.value")}</Th>
                  </tr>
                </thead>
                <tbody>
                  {data.evidence.map((ev, i) => (
                    <tr key={i}>
                      <Td className="text-[12px]">{ev.label}</Td>
                      <Td align="right" className="tnum text-[12px] font-semibold text-fg">{ev.value}</Td>
                    </tr>
                  ))}
                </tbody>
              </TableWrap>
            </div>
          )}
          <p className="mt-2 text-[11px] leading-5 text-muted">{t("sup.baseUnit")}</p>
        </div>
      </div>
    </>
  );
}

/* ------------------------------ Profitability ------------------------------ */

function ProfitReportSection({ data, option, t, locale }: { data: ProfitabilityResponse; option: EChartsOption; t: TFunc; locale: Locale }) {
  const u = data.per_unit;
  const cur = data.currency;
  const money = (v: number | null | undefined) => (v == null ? "—" : fmtMoney(v, cur, locale, 2));
  const positive = u.profit >= 0;
  const rows: { label: string; value: number; strong?: boolean; tone?: "pos" | "neg" }[] = [
    { label: t("profit.row.price"), value: u.selling_price, strong: true },
    { label: t("profit.row.unitCost", { cny: fmtNumber(data.inputs.unit_cost_cny, 2), rate: fmtNumber(data.inputs.exchange_rate, 4) }), value: u.unit_cost_selling },
    { label: t("profit.row.freight"), value: u.freight },
    { label: `${t("profit.row.duty")} (${fmtNumber(data.inputs.duty_rate_pct, 1)}%)`, value: u.duty },
    { label: t("profit.row.landed"), value: u.landed_cost, strong: true },
    { label: `${t("profit.row.platform")} (${fmtNumber(data.inputs.platform_fee_pct, 1)}%)`, value: u.platform_fee },
    { label: `${t("profit.row.payment")} (${fmtNumber(data.inputs.payment_fee_pct, 1)}%)`, value: u.payment_fee },
    { label: t("profit.row.marketing"), value: u.marketing },
    { label: t("profit.row.other"), value: u.other_costs },
    { label: t("profit.row.totalCost"), value: u.total_cost, strong: true },
    { label: t("profit.row.profit"), value: u.profit, strong: true, tone: positive ? "pos" : "neg" },
  ];
  return (
    <>
      {data.warnings.length > 0 ? (
        <div className="px-5 pb-4">
          <Alert tone="warn">
            <ul className="space-y-1">
              {data.warnings.map((w, i) => <li key={i}>• {w}</li>)}
            </ul>
          </Alert>
        </div>
      ) : null}
      <div className="grid gap-3 px-5 pb-4 sm:grid-cols-2 xl:grid-cols-4">
        <MiniStat label={t("profit.kpi.profit")} value={money(u.profit)} tone={positive ? "pos" : "neg"} />
        <MiniStat label={t("profit.kpi.margin")} value={`${fmtNumber(u.profit_margin_pct, 1)}%`} />
        <MiniStat label={t("profit.kpi.roi")} value={u.roi_pct != null ? `${fmtNumber(u.roi_pct, 1)}%` : "—"} />
        <MiniStat label={t("profit.kpi.breakeven")} value={money(u.break_even_price)} />
      </div>
      <div className="grid gap-5 px-5 pb-4 xl:grid-cols-[1.1fr_1fr]">
        <div className="overflow-x-auto rounded-lg border border-border">
          <TableWrap>
            <thead>
              <tr>
                <Th>{t("profit.item")}</Th>
                <Th align="right">{t("profit.amount")}</Th>
                <Th align="right">{t("profit.sharePrice")}</Th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r, i) => (
                <tr key={i} className={cn(r.strong && "bg-surface-2/60")}>
                  <Td className={cn("text-[12.5px]", r.strong ? "font-semibold text-fg" : "text-fg-2")}>{r.label}</Td>
                  <Td align="right" className={cn("tnum font-semibold", r.tone === "pos" ? "text-success" : r.tone === "neg" ? "text-danger" : r.strong ? "text-fg" : "text-fg-2")}>{money(r.value)}</Td>
                  <Td align="right" className="tnum text-muted">{u.selling_price > 0 ? `${fmtNumber((r.value / u.selling_price) * 100, 1)}%` : "—"}</Td>
                </tr>
              ))}
            </tbody>
          </TableWrap>
        </div>
        <div>
          <div className="mb-1 text-xs font-semibold tracking-wide text-muted uppercase">{t("profit.chart.title")} · {cur}</div>
          <EChart option={option} height={300} ariaLabel={t("profit.chart.title")} />
        </div>
      </div>
      <div className="grid gap-3 px-5 pb-4 sm:grid-cols-2">
        <div className="rounded-lg border border-border bg-surface-2 p-3.5">
          <div className="text-[11px] font-semibold tracking-wide text-muted uppercase">{t("profit.monthly")}</div>
          <div className="mt-1 flex flex-wrap items-baseline justify-between gap-2">
            <span className="text-xs text-muted">{fmtInt(data.monthly.units, locale)} · {t("profit.volume.revenue")}: {money(data.monthly.revenue)}</span>
            <span className={cn("tnum text-[15px] font-semibold", data.monthly.profit >= 0 ? "text-success" : "text-danger")}>{money(data.monthly.profit)}</span>
          </div>
        </div>
        <div className="rounded-lg border border-border bg-surface-2 p-3.5">
          <div className="text-[11px] font-semibold tracking-wide text-muted uppercase">{t("profit.order")}</div>
          <div className="mt-1 flex flex-wrap items-baseline justify-between gap-2">
            <span className="text-xs text-muted">{fmtInt(data.order.units, locale)} · {t("profit.volume.revenue")}: {money(data.order.revenue)}</span>
            <span className={cn("tnum text-[15px] font-semibold", data.order.profit >= 0 ? "text-success" : "text-danger")}>{money(data.order.profit)}</span>
          </div>
        </div>
      </div>
      <div className="border-t border-border p-5">
        <div className="grid gap-4 lg:grid-cols-2">
          <div>
            <div className="text-xs font-semibold tracking-wide text-muted uppercase">{t("profit.classification")}</div>
            <p className="mt-1.5 text-[12.5px] leading-6 text-fg-2">{data.classification.note}</p>
            <div className="mt-2.5 grid gap-2 sm:grid-cols-2">
              <div>
                <div className="mb-1 text-[10.5px] font-semibold tracking-wide text-success uppercase">{t("profit.verified")}</div>
                <ul className="space-y-0.5 text-[11.5px] leading-5 text-fg-2">{data.classification.verified.map((v, i) => <li key={i}>• {v}</li>)}</ul>
              </div>
              <div>
                <div className="mb-1 text-[10.5px] font-semibold tracking-wide text-warn uppercase">{t("profit.estimated")}</div>
                <ul className="space-y-0.5 text-[11.5px] leading-5 text-fg-2">{data.classification.estimated.map((v, i) => <li key={i}>• {v}</li>)}</ul>
              </div>
            </div>
          </div>
          <div>
            <div className="text-xs font-semibold tracking-wide text-muted uppercase">{t("common.assumptions")}</div>
            <ul className="mt-1.5 space-y-1.5">
              {data.assumptions.map((x, i) => (
                <li key={i} className="flex gap-2 text-[12.5px] leading-5 text-fg-2"><span className="mt-2 h-1 w-1 shrink-0 rounded-full bg-primary" aria-hidden /><span>{x}</span></li>
              ))}
            </ul>
          </div>
        </div>
      </div>
    </>
  );
}

/* ------------------------------ Marketing ------------------------------ */

function MarketingReportSection({ data, t }: { data: ReportResponse["marketing"]; t: TFunc }) {
  const l = data.listing;
  return (
    <div className="mt-3 space-y-4">
      <div className="rounded-lg border border-border bg-surface-2 p-4">
        <div className="text-[11px] font-semibold tracking-wide text-muted uppercase">{t("mkt.listingTitle")}</div>
        <div className="mt-1 text-[15px] leading-6 font-semibold text-fg">{l.title}</div>
        <ul className="mt-2.5 space-y-1.5">
          {l.bullet_points.map((b, i) => (
            <li key={i} className="flex gap-2 text-[13px] leading-6 text-fg-2"><CheckCircle2 className="mt-1 h-3.5 w-3.5 shrink-0 text-accent" /><span>{b}</span></li>
          ))}
        </ul>
        <p className="mt-3 border-t border-border pt-3 text-[13px] leading-6 whitespace-pre-line text-fg-2">{l.description}</p>
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <div>
          <div className="mb-1.5 text-[11px] font-semibold tracking-wide text-muted uppercase">{t("mkt.seo")}</div>
          <div className="flex flex-wrap gap-1.5">
            {l.seo_keywords.map((k, i) => <span key={i} className="rounded-md border border-border bg-surface-2 px-2 py-0.5 text-[11.5px] text-fg-2">{k}</span>)}
          </div>
        </div>
        <div>
          <div className="mb-1.5 text-[11px] font-semibold tracking-wide text-muted uppercase">{t("mkt.hashtags")}</div>
          <div className="flex flex-wrap gap-1.5">
            {l.hashtags.map((h, i) => <span key={i} className="rounded-full bg-primary-soft px-2 py-0.5 text-[11.5px] font-medium text-primary">{h}</span>)}
          </div>
        </div>
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <div>
          <div className="mb-1.5 text-[11px] font-semibold tracking-wide text-muted uppercase">{t("mkt.adHeadlines")}</div>
          <ul className="space-y-1">
            {l.ad_headlines.map((h, i) => <li key={i} className="text-[12.5px] leading-5 text-fg-2">• {h}</li>)}
          </ul>
        </div>
        <div>
          <div className="mb-1.5 text-[11px] font-semibold tracking-wide text-muted uppercase">{t("mkt.localNotes")}</div>
          <ul className="space-y-1">
            {data.local_notes.map((n, i) => <li key={i} className="text-[12.5px] leading-5 text-fg-2">• {n}</li>)}
          </ul>
        </div>
      </div>
      <div className="rounded-lg border border-warn/30 bg-warn-soft px-3.5 py-2.5 text-[12px] leading-5 text-fg-2">
        <span className="font-semibold text-warn">{t("common.disclaimer")}:</span> {data.disclaimer}
      </div>
    </div>
  );
}
