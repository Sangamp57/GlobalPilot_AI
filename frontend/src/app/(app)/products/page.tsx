"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { Globe, Package, Search, TrendingUp } from "lucide-react";
import type { EChartsOption } from "echarts";
import { EChart, tooltipStyle, useChartTokens } from "@/components/charts/EChart";
import { useI18n } from "@/components/providers";
import {
  Badge, Card, CardHeader, Collapsible, EmptyState, ErrorState, Input, ScoreBar, Select, SourceList, TableWrap, Td, Th, buttonClass,
} from "@/components/ui";
import { api } from "@/lib/api";
import { useApi } from "@/lib/hooks";
import { fmtPct, fmtScore, fmtUsd, pickName } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { ProductOpportunity } from "@/lib/types";

const BREAKDOWN_KEYS = ["size", "growth", "momentum", "market"] as const;

export default function ProductsPage() {
  const { t, locale } = useI18n();
  const [category, setCategory] = useState("");
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<number[]>([]);
  const [limitNotice, setLimitNotice] = useState(false);

  const opportunities = useApi((signal) => api.products.opportunities({ limit: 50, ...(category ? { category } : {}) }, signal), [category]);
  const categories = useApi((signal) => api.products.categories(signal), []);

  const all = opportunities.data?.results ?? [];
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return all;
    return all.filter((p) => [p.name_en, p.name_zh, p.hs_code, p.category].some((v) => v?.toLowerCase().includes(q)));
  }, [all, query]);

  const selectedItems = useMemo(
    () => selected.map((id) => all.find((p) => p.product_id === id)).filter((p): p is ProductOpportunity => Boolean(p)),
    [selected, all],
  );

  const toggle = (id: number) => {
    setSelected((prev) => {
      if (prev.includes(id)) return prev.filter((x) => x !== id);
      if (prev.length >= 4) {
        setLimitNotice(true);
        return prev;
      }
      setLimitNotice(false);
      return [...prev, id];
    });
  };

  const breakdownLabel: Record<(typeof BREAKDOWN_KEYS)[number], string> = {
    size: t("products.b.size"),
    growth: t("products.b.growth"),
    momentum: t("products.b.momentum"),
    market: t("products.b.market"),
  };

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-fg sm:text-[28px] sm:leading-9">{t("products.title")}</h1>
        <p className="mt-1.5 max-w-3xl text-sm leading-6 text-muted">{t("products.subtitle")}</p>
      </div>

      {/* Filters */}
      <Card className="p-4">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
          <div className="relative min-w-0 flex-1">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-muted" />
            <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t("products.searchPlaceholder")} className="pl-9" aria-label={t("common.search")} />
          </div>
          <div className="w-full lg:w-64">
            <Select value={category} onChange={(e) => setCategory(e.target.value)} aria-label={t("common.category")}>
              <option value="">{t("products.allCategories")}</option>
              {(categories.data?.items ?? []).map((c) => (
                <option key={c.category} value={c.category}>{c.category} ({c.count})</option>
              ))}
            </Select>
          </div>
          <div className="text-xs leading-5 text-muted lg:max-w-xs lg:text-right">{t("products.weightsNote")}</div>
        </div>
      </Card>

      {opportunities.loading && !opportunities.data ? (
        <Card className="space-y-3 p-5" role="status" aria-live="polite">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="flex items-center gap-4">
              <div className="skeleton h-9 w-9 rounded-lg" />
              <div className="flex-1 space-y-1.5">
                <div className="skeleton h-4 w-1/3" />
                <div className="skeleton h-3 w-1/4" />
              </div>
              <div className="skeleton hidden h-3 w-40 sm:block" />
            </div>
          ))}
          <span className="sr-only">{t("common.loading")}</span>
        </Card>
      ) : opportunities.error && !opportunities.data ? (
        <ErrorState error={opportunities.error} onRetry={opportunities.reload} />
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-2 text-[13px] text-muted">
            <span className="tnum">{t("products.count", { shown: filtered.length, total: all.length })}</span>
            {selected.length > 0 ? (
              <div className="flex items-center gap-2">
                <Badge tone="blue">{t("products.compareSelected", { n: selected.length })}</Badge>
                <button type="button" onClick={() => { setSelected([]); setLimitNotice(false); }} className="cursor-pointer text-xs font-semibold text-primary underline-offset-2 hover:underline">
                  {t("products.clear")}
                </button>
              </div>
            ) : null}
          </div>

          <Card className="overflow-hidden">
            {all.length === 0 ? (
              <EmptyState icon={<Package className="h-5 w-5" />} title={t("products.empty")} />
            ) : filtered.length === 0 ? (
              <EmptyState icon={<Search className="h-5 w-5" />} title={t("products.noMatch")} />
            ) : (
              <TableWrap>
                <thead>
                  <tr>
                    <Th className="w-10">{t("products.compare")}</Th>
                    <Th className="w-10">#</Th>
                    <Th>{t("products.col.product")}</Th>
                    <Th align="right">{t("products.col.imports")}</Th>
                    <Th align="right">{t("products.col.growth")}</Th>
                    <Th className="min-w-36">{t("products.col.score")}</Th>
                    <Th className="min-w-44">{t("products.col.breakdown")}</Th>
                    <Th align="right">{t("products.col.actions")}</Th>
                  </tr>
                </thead>
                <tbody>
                  {filtered.map((p) => {
                    const checked = selected.includes(p.product_id);
                    return (
                      <tr key={p.product_id} className={cn("transition-colors hover:bg-surface-2", checked && "bg-primary-soft/40")}>
                        <Td>
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggle(p.product_id)}
                            aria-label={`${t("products.compare")}: ${pickName(locale, p.name_en, p.name_zh)}`}
                            className="h-4 w-4 cursor-pointer accent-[var(--primary)]"
                          />
                        </Td>
                        <Td className="tnum">
                          <span className={cn("inline-flex h-6.5 w-6.5 items-center justify-center rounded-lg text-xs font-bold", p.rank <= 3 ? "bg-primary text-white" : "bg-surface-3 text-fg-2")}>{p.rank}</span>
                        </Td>
                        <Td>
                          <div className="text-[13.5px] font-semibold text-fg">{pickName(locale, p.name_en, p.name_zh)}</div>
                          <div className="mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11.5px] text-muted">
                            <span className="font-mono">HS {p.hs_code}</span>
                            <span>·</span>
                            <span>{p.category}</span>
                          </div>
                          {p.best_market ? (
                            <div className="mt-1 text-[11.5px] text-muted">
                              {t("products.bestMarket")}: <span className="font-medium text-fg-2">{pickName(locale, p.best_market.name_en, p.best_market.name_zh)}</span>{" "}
                              <span className="tnum text-primary">({fmtScore(p.best_market.score)})</span>
                            </div>
                          ) : null}
                        </Td>
                        <Td align="right">
                          <div className="tnum text-[13.5px] font-semibold text-fg">{fmtUsd(p.total_imports_usd)}</div>
                          {p.latest_year ? <div className="tnum text-[11px] text-muted">{p.latest_year}</div> : null}
                        </Td>
                        <Td align="right">
                          <div className={cn("tnum text-[13px] font-semibold", p.cagr_pct != null && (p.cagr_pct >= 0 ? "text-success" : "text-danger"))}>{fmtPct(p.cagr_pct, 1, true)}</div>
                          <div className={cn("tnum text-[11.5px]", p.yoy_growth_pct != null && (p.yoy_growth_pct >= 0 ? "text-success" : "text-danger"))}>{fmtPct(p.yoy_growth_pct, 1, true)}</div>
                        </Td>
                        <Td>
                          <div className="flex items-center gap-2">
                            <span className="tnum w-11 text-lg font-semibold text-fg">{fmtScore(p.opportunity_score)}</span>
                            <ScoreBar value={p.opportunity_score} className="flex-1" />
                          </div>
                        </Td>
                        <Td>
                          <div className="grid grid-cols-2 gap-x-3 gap-y-1">
                            {BREAKDOWN_KEYS.map((key) => (
                              <div key={key} className="flex items-center gap-1.5">
                                <span className="w-14 shrink-0 text-[11px] text-muted">{breakdownLabel[key]}</span>
                                <ScoreBar value={p.breakdown[key]} tone={key === "market" ? "teal" : key === "growth" ? "amber" : key === "momentum" ? "violet" : "blue"} className="flex-1" />
                                <span className="tnum w-6 shrink-0 text-right text-[11px] font-medium text-fg-2">{Math.round(p.breakdown[key])}</span>
                              </div>
                            ))}
                          </div>
                        </Td>
                        <Td align="right">
                          <div className="flex justify-end gap-1.5">
                            <Link href={`/markets?product=${p.product_id}`} className={buttonClass("secondary", "sm")}>
                              <Globe className="h-3.5 w-3.5" /> <span className="hidden xl:inline">{t("products.openMarkets")}</span>
                            </Link>
                            <Link href={`/forecast?product=${p.product_id}`} className={buttonClass("secondary", "sm")}>
                              <TrendingUp className="h-3.5 w-3.5" /> <span className="hidden xl:inline">{t("products.openForecast")}</span>
                            </Link>
                          </div>
                        </Td>
                      </tr>
                    );
                  })}
                </tbody>
              </TableWrap>
            )}
          </Card>

          {all.length >= 50 ? <p className="text-xs leading-5 text-muted">{t("products.truncated", { n: 50 })}</p> : null}

          {/* Comparison */}
          <ComparePanel items={selectedItems} limitNotice={limitNotice} breakdownLabel={breakdownLabel} />
        </>
      )}

      {opportunities.data ? (
        <Card className="p-5">
          <Collapsible title={t("common.methodology")}>
            <p className="leading-6">{opportunities.data.methodology}</p>
            <div className="mt-4">
              <div className="mb-1.5 text-xs font-semibold tracking-wide text-muted uppercase">{t("common.sources")}</div>
              <SourceList sources={opportunities.data.sources} />
            </div>
            <p className="mt-3 text-xs text-muted">{t("common.generatedAt")}: {new Date(opportunities.data.generated_at).toLocaleString(locale === "zh" ? "zh-CN" : "en-US")}</p>
          </Collapsible>
        </Card>
      ) : null}
    </div>
  );
}

function ComparePanel({
  items,
  limitNotice,
  breakdownLabel,
}: {
  items: ProductOpportunity[];
  limitNotice: boolean;
  breakdownLabel: Record<(typeof BREAKDOWN_KEYS)[number], string>;
}) {
  const { t, locale } = useI18n();
  const tokens = useChartTokens();

  const radarOption = useMemo<EChartsOption>(() => {
    return {
      backgroundColor: "transparent",
      color: tokens.palette,
      tooltip: { trigger: "item", ...tooltipStyle(tokens) },
      legend: { bottom: 0, textStyle: { color: tokens.muted, fontSize: 11 }, itemWidth: 12, itemHeight: 8, icon: "roundRect" },
      radar: {
        indicator: BREAKDOWN_KEYS.map((key) => ({ name: breakdownLabel[key], max: 100 })),
        radius: "62%",
        center: ["50%", "48%"],
        axisName: { color: tokens.muted, fontSize: 11 },
        splitLine: { lineStyle: { color: tokens.split } },
        splitArea: { areaStyle: { color: ["transparent", tokens.dark ? "rgba(255,255,255,0.015)" : "rgba(10,22,40,0.015)"] } },
        axisLine: { lineStyle: { color: tokens.split } },
      },
      series: [
        {
          type: "radar",
          symbolSize: 4,
          data: items.map((p) => ({
            name: pickName(locale, p.name_en, p.name_zh),
            value: BREAKDOWN_KEYS.map((key) => Math.round(p.breakdown[key] * 10) / 10),
            areaStyle: { opacity: 0.1 },
            lineStyle: { width: 2 },
          })),
        },
      ],
    };
  }, [items, tokens, breakdownLabel, locale]);

  return (
    <Card className="p-5">
      <CardHeader title={t("products.compareTitle")} subtitle={t("products.compareHint")} icon={<Package className="h-4.5 w-4.5" />} />
      {limitNotice ? <p className="mt-3 text-xs font-medium text-warn">{t("products.compareLimit")}</p> : null}
      {items.length < 2 ? (
        <EmptyState icon={<Package className="h-5 w-5" />} title={t("products.compareNeedTwo")} className="py-8" />
      ) : (
        <div className="mt-4 grid gap-5 lg:grid-cols-[1fr_1fr]">
          <div>
            <div className="mb-2 text-xs font-semibold tracking-wide text-muted uppercase">{t("products.radar")}</div>
            <EChart option={radarOption} height={320} ariaLabel={t("products.radar")} />
          </div>
          <div className="overflow-x-auto">
            <TableWrap>
              <thead>
                <tr>
                  <Th>{t("products.col.product")}</Th>
                  <Th align="right">{t("products.col.score")}</Th>
                  {BREAKDOWN_KEYS.map((k) => (
                    <Th key={k} align="right">{breakdownLabel[k]}</Th>
                  ))}
                  <Th align="right">{t("products.col.imports")}</Th>
                  <Th align="right">{t("products.metric.avgMarket")}</Th>
                </tr>
              </thead>
              <tbody>
                {items.map((p, i) => (
                  <tr key={p.product_id}>
                    <Td>
                      <div className="flex items-center gap-2">
                        <span className="h-2.5 w-2.5 shrink-0 rounded-sm" style={{ background: tokens.palette[i % tokens.palette.length] }} />
                        <div>
                          <div className="text-[13px] font-semibold text-fg">{pickName(locale, p.name_en, p.name_zh)}</div>
                          <div className="font-mono text-[11px] text-muted">HS {p.hs_code}</div>
                        </div>
                      </div>
                    </Td>
                    <Td align="right" className="tnum font-semibold text-fg">{fmtScore(p.opportunity_score)}</Td>
                    {BREAKDOWN_KEYS.map((k) => (
                      <Td key={k} align="right" className="tnum">{fmtScore(p.breakdown[k], 0)}</Td>
                    ))}
                    <Td align="right" className="tnum">{fmtUsd(p.total_imports_usd)}</Td>
                    <Td align="right" className="tnum">{fmtScore(p.avg_market_score)}</Td>
                  </tr>
                ))}
              </tbody>
            </TableWrap>
          </div>
        </div>
      )}
    </Card>
  );
}
