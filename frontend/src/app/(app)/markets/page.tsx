"use client";

import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Building2, Globe, MapPin, RotateCcw, Search, SlidersHorizontal, X, Zap } from "lucide-react";
import type { EChartsOption } from "echarts";
import { EChart, escapeHtml, tooltipStyle, useChartTokens } from "@/components/charts/EChart";
import { WorldMap } from "@/components/charts/WorldMap";
import { useI18n } from "@/components/providers";
import {
  Alert, Badge, Button, Card, CardHeader, Collapsible, EmptyState, ErrorState, Field, GradeBadge, LoadingBlock, ScoreBar,
  Select, Skeleton, SourceList, TableWrap, Td, Th,
} from "@/components/ui";
import { api } from "@/lib/api";
import { useApi } from "@/lib/hooks";
import { fmtInt, fmtNumber, fmtPct, fmtScore, fmtUsd, pickName } from "@/lib/format";
import { cn, normalizeWeights } from "@/lib/utils";
import type {
  Country, MarketComponentKey, MarketProfileResponse, MarketScoreResponse, MarketScoreResult, MarketWeights,
} from "@/lib/types";

const COMPONENT_KEYS: MarketComponentKey[] = ["market_size", "growth", "momentum", "economic_strength", "openness", "stability"];
const DEFAULT_WEIGHTS: MarketWeights = { market_size: 25, growth: 25, momentum: 15, economic_strength: 15, openness: 10, stability: 10 };

type TFunc = ReturnType<typeof useI18n>["t"];

const componentKey: Record<MarketComponentKey, `markets.comp.${MarketComponentKey}`> = {
  market_size: "markets.comp.market_size",
  growth: "markets.comp.growth",
  momentum: "markets.comp.momentum",
  economic_strength: "markets.comp.economic_strength",
  openness: "markets.comp.openness",
  stability: "markets.comp.stability",
};

function roundWeights(w: MarketWeights): MarketWeights {
  const out = {} as MarketWeights;
  for (const k of COMPONENT_KEYS) out[k] = Math.round(w[k] * 10000) / 10000;
  return out;
}

function formatRaw(component: { raw: number | null; unit: string } | undefined): string {
  if (!component || component.raw == null) return "—";
  const unit = (component.unit || "").trim();
  if (/usd/i.test(unit) && !/%/.test(unit)) return fmtUsd(component.raw, undefined, 3);
  if (unit === "%" || /pct|percent/i.test(unit)) return `${fmtNumber(component.raw, 1)}%`;
  return `${fmtNumber(component.raw, 2)}${unit ? ` ${unit}` : ""}`;
}

export default function MarketsPage() {
  const { t } = useI18n();
  return (
    <Suspense fallback={<Card className="mx-auto max-w-lg"><LoadingBlock rows={3} label={t("common.loading")} /></Card>}>
      <MarketsInner />
    </Suspense>
  );
}

function MarketsInner() {
  const { t, locale } = useI18n();
  const searchParams = useSearchParams();
  const paramProduct = Number(searchParams.get("product")) || null;

  const products = useApi((signal) => api.products.list({ limit: 100 }, signal), []);
  const countries = useApi((signal) => api.countries.list(undefined, signal), []);

  const [productId, setProductId] = useState<number | null>(paramProduct);
  const [selectedCountries, setSelectedCountries] = useState<string[]>([]);
  const [weights, setWeights] = useState<MarketWeights>(DEFAULT_WEIGHTS);
  const [windowYears, setWindowYears] = useState(5);

  const [result, setResult] = useState<MarketScoreResponse | null>(null);
  const [scoring, setScoring] = useState(false);
  const [scoreError, setScoreError] = useState<unknown>(null);
  const [selectedCode, setSelectedCode] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const normalized = useMemo(() => normalizeWeights(weights), [weights]);

  const runScore = useCallback(
    async (pidOverride?: number) => {
      const pid = pidOverride ?? productId;
      if (!pid) return;
      abortRef.current?.abort();
      const ctrl = new AbortController();
      abortRef.current = ctrl;
      setScoring(true);
      setScoreError(null);
      try {
        const res = await api.markets.score(
          {
            product_id: pid,
            country_codes: selectedCountries.length ? selectedCountries : undefined,
            weights: roundWeights(normalizeWeights(weights)),
            window_years: windowYears,
          },
          ctrl.signal,
        );
        if (ctrl.signal.aborted) return;
        setResult(res);
        setSelectedCode((prev) => (prev && res.results.some((r) => r.country_code === prev) ? prev : (res.results[0]?.country_code ?? null)));
      } catch (err) {
        if (err && typeof err === "object" && (err as { name?: string }).name === "AbortError") return;
        setScoreError(err);
      } finally {
        if (abortRef.current === ctrl) setScoring(false);
      }
    },
    [productId, selectedCountries, weights, windowYears],
  );
  const runRef = useRef(runScore);
  useEffect(() => {
    runRef.current = runScore;
  });

  // Pick a default product once products arrive.
  useEffect(() => {
    if (!products.data) return;
    const items = products.data.items;
    if (items.length === 0) return;
    if (productId == null || !items.some((p) => p.id === productId)) {
      setProductId(items[0].id);
    }
  }, [products.data, productId]);

  // Auto-run whenever the product changes (and on first load).
  useEffect(() => {
    if (productId) runRef.current(productId);
  }, [productId]);

  useEffect(() => () => abortRef.current?.abort(), []);

  const selectedResult = useMemo(
    () => result?.results.find((r) => r.country_code === selectedCode) ?? null,
    [result, selectedCode],
  );

  const setWeight = (key: MarketComponentKey, value: number) => setWeights((prev) => ({ ...prev, [key]: value }));

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-fg sm:text-[28px] sm:leading-9">{t("markets.title")}</h1>
        <p className="mt-1.5 max-w-3xl text-sm leading-6 text-muted">{t("markets.subtitle")}</p>
      </div>

      {/* Configuration */}
      <Card className="p-5">
        {products.loading && !products.data ? (
          <LoadingBlock rows={2} label={t("common.loading")} />
        ) : products.error ? (
          <ErrorState error={products.error} onRetry={products.reload} compact />
        ) : !products.data || products.data.items.length === 0 ? (
          <EmptyState icon={<Globe className="h-5 w-5" />} title={t("common.empty")} />
        ) : (
          <div className="space-y-5">
            <div className="grid gap-4 lg:grid-cols-[1.2fr_1fr_auto] lg:items-end">
              <Field label={t("common.product")} htmlFor="mk-product" required>
                <Select id="mk-product" value={productId ?? ""} onChange={(e) => setProductId(Number(e.target.value) || null)}>
                  {products.data.items.map((p) => (
                    <option key={p.id} value={p.id}>HS {p.hs_code} · {pickName(locale, p.name_en, p.name_zh)}</option>
                  ))}
                </Select>
              </Field>
              <Field label={t("markets.window")} htmlFor="mk-window" hint={t("markets.windowHint")}>
                <Select id="mk-window" value={windowYears} onChange={(e) => setWindowYears(Number(e.target.value))}>
                  {[3, 4, 5, 6, 7, 8, 9, 10].map((y) => (
                    <option key={y} value={y}>{y}</option>
                  ))}
                </Select>
              </Field>
              <Button size="lg" onClick={() => runScore()} loading={scoring} className="w-full lg:w-auto">
                {!scoring ? <Zap className="h-4 w-4" /> : null}
                {scoring ? t("markets.running") : t("markets.run")}
              </Button>
            </div>

            <div className="grid gap-5 xl:grid-cols-[1fr_1.15fr]">
              {/* Country picker */}
              <div>
                <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
                  <div className="text-[13px] font-medium text-fg-2">
                    {t("markets.countries")}
                    {selectedCountries.length > 0 ? <Badge tone="blue" className="ml-2">{t("markets.selectedCount", { n: selectedCountries.length })}</Badge> : null}
                  </div>
                  {selectedCountries.length > 0 ? (
                    <button type="button" onClick={() => setSelectedCountries([])} className="cursor-pointer text-xs font-semibold text-primary underline-offset-2 hover:underline">
                      {t("markets.clearCountries")}
                    </button>
                  ) : null}
                </div>
                <CountryPicker
                  countries={countries.data ?? []}
                  loading={countries.loading && !countries.data}
                  selected={selectedCountries}
                  onChange={setSelectedCountries}
                  locale={locale}
                  t={t}
                />
                <p className="mt-1.5 text-xs leading-5 text-muted">
                  {selectedCountries.length === 0 ? t("markets.countriesHint") : t("markets.allMarkets") + " + " + t("markets.selectedCount", { n: selectedCountries.length })}
                </p>
              </div>

              {/* Weights */}
              <div>
                <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 text-[13px] font-medium text-fg-2">
                    <SlidersHorizontal className="h-3.5 w-3.5 text-muted" /> {t("markets.weights")}
                  </div>
                  <button
                    type="button"
                    onClick={() => setWeights(DEFAULT_WEIGHTS)}
                    className="inline-flex cursor-pointer items-center gap-1 text-xs font-semibold text-primary underline-offset-2 hover:underline"
                  >
                    <RotateCcw className="h-3 w-3" /> {t("markets.resetWeights")}
                  </button>
                </div>
                <div className="grid gap-x-5 gap-y-3 rounded-lg border border-border bg-surface-2 p-3.5 sm:grid-cols-2">
                  {COMPONENT_KEYS.map((key) => (
                    <div key={key}>
                      <div className="mb-1 flex items-baseline justify-between gap-2">
                        <label htmlFor={`w-${key}`} className="text-[12.5px] font-medium text-fg-2">{t(componentKey[key])}</label>
                        <span className="tnum text-xs font-semibold text-primary">{(normalized[key] * 100).toFixed(0)}%</span>
                      </div>
                      <input
                        id={`w-${key}`}
                        type="range"
                        min={0}
                        max={50}
                        step={1}
                        value={weights[key]}
                        onChange={(e) => setWeight(key, Number(e.target.value))}
                        className="gp-range"
                      />
                    </div>
                  ))}
                </div>
                <p className="mt-1.5 text-xs leading-5 text-muted">{t("markets.weightsHint")}</p>
              </div>
            </div>
          </div>
        )}
      </Card>

      {scoreError ? <ErrorState error={scoreError} onRetry={() => runScore()} title={t("common.errorTitle")} compact /> : null}

      {scoring && !result ? (
        <div className="grid gap-5 xl:grid-cols-[1.25fr_1fr]">
          <Card className="space-y-3 p-5">
            <div className="skeleton h-4 w-40" />
            {Array.from({ length: 8 }).map((_, i) => <div key={i} className="skeleton h-9 w-full" />)}
          </Card>
          <Card className="space-y-3 p-5">
            <div className="skeleton h-4 w-32" />
            <div className="skeleton h-[360px] w-full rounded-lg" />
          </Card>
        </div>
      ) : null}

      {!result && !scoring && !scoreError ? (
        <Card>
          <EmptyState icon={<Globe className="h-5 w-5" />} title={t("markets.noResult")} />
        </Card>
      ) : null}

      {result ? (
        <div className={cn("space-y-5 transition-opacity", scoring && "opacity-60")} aria-busy={scoring}>
          {/* Ranking + map */}
          <div className="grid gap-5 xl:grid-cols-[1.25fr_1fr]">
            <Card className="flex flex-col overflow-hidden">
              <div className="p-5 pb-4">
                <CardHeader
                  title={t("markets.ranking")}
                  subtitle={t("markets.rankingSub", { n: result.results.length, y: result.window_years })}
                  icon={<Globe className="h-4.5 w-4.5" />}
                  action={
                    <div className="text-right text-[11.5px] leading-5 text-muted">
                      <div className="font-semibold text-fg-2">{pickName(locale, result.product.name_en, result.product.name_zh)}</div>
                      <div className="font-mono">HS {result.product.hs_code}</div>
                    </div>
                  }
                />
              </div>
              {result.results.length === 0 ? (
                <EmptyState icon={<Globe className="h-5 w-5" />} title={t("common.empty")} />
              ) : (
                <div className="max-h-[520px] overflow-auto">
                  <TableWrap>
                    <thead className="sticky top-0 z-10">
                      <tr>
                        <Th className="w-12">{t("markets.col.rank")}</Th>
                        <Th>{t("markets.col.country")}</Th>
                        <Th className="min-w-32">{t("markets.col.score")}</Th>
                        <Th align="center">{t("markets.col.grade")}</Th>
                        <Th align="right">{t("markets.col.imports")}</Th>
                        <Th align="right">{t("markets.col.cagr")}</Th>
                        <Th align="right">{t("markets.col.yoy")}</Th>
                      </tr>
                    </thead>
                    <tbody>
                      {result.results.map((r) => {
                        const active = r.country_code === selectedCode;
                        return (
                          <tr
                            key={r.country_code}
                            onClick={() => setSelectedCode(r.country_code)}
                            className={cn("cursor-pointer transition-colors hover:bg-surface-2", active && "bg-primary-soft/60 hover:bg-primary-soft/60")}
                          >
                            <Td className="tnum font-semibold text-muted">{r.rank}</Td>
                            <Td>
                              <div className="flex items-center gap-2">
                                <span className={cn("h-6 w-1 rounded-full", active ? "bg-primary" : "bg-transparent")} aria-hidden />
                                <div className="min-w-0">
                                  <div className="truncate text-[13.5px] font-semibold text-fg">{pickName(locale, r.country_name, r.name_zh)}</div>
                                  <div className="truncate text-[11.5px] text-muted"><span className="font-mono">{r.country_code}</span> · {r.region}</div>
                                </div>
                              </div>
                            </Td>
                            <Td>
                              <div className="flex items-center gap-2">
                                <span className="tnum w-10 text-sm font-semibold text-fg">{fmtScore(r.score)}</span>
                                <ScoreBar value={r.score} className="min-w-14 flex-1" />
                              </div>
                            </Td>
                            <Td align="center"><GradeBadge grade={r.grade} /></Td>
                            <Td align="right">
                              <div className="tnum font-medium text-fg">{fmtUsd(r.latest_imports_usd)}</div>
                              <div className="tnum text-[11px] text-muted">{r.latest_year}</div>
                            </Td>
                            <Td align="right" className={cn("tnum font-medium", r.import_cagr_pct != null && (r.import_cagr_pct >= 0 ? "text-success" : "text-danger"))}>{fmtPct(r.import_cagr_pct, 1, true)}</Td>
                            <Td align="right" className={cn("tnum font-medium", r.latest_yoy_pct != null && (r.latest_yoy_pct >= 0 ? "text-success" : "text-danger"))}>{fmtPct(r.latest_yoy_pct, 1, true)}</Td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </TableWrap>
                </div>
              )}
              <div className="border-t border-border px-4 py-3 text-xs leading-5 text-muted">
                {result.excluded.length === 0 ? (
                  <span>{t("markets.excludedNone")}</span>
                ) : (
                  <Collapsible title={t("markets.excluded", { n: result.excluded.length })}>
                    <p>{t("markets.excludedHint")}</p>
                    <ul className="mt-2 space-y-1">
                      {result.excluded.map((ex) => (
                        <li key={ex.country_code}><span className="font-mono font-semibold text-fg-2">{ex.country_code}</span> — {ex.reason}</li>
                      ))}
                    </ul>
                  </Collapsible>
                )}
              </div>
            </Card>

            <Card className="p-5">
              <CardHeader title={t("markets.map")} subtitle={t("markets.mapSub")} icon={<MapPin className="h-4.5 w-4.5" />} />
              <div className="mt-3">
                {result.results.length === 0 ? (
                  <EmptyState icon={<Globe className="h-5 w-5" />} title={t("dash.map.noData")} />
                ) : (
                  <WorldMap
                    height={440}
                    selectedCode={selectedCode}
                    onSelect={(code) => code && setSelectedCode(code)}
                    data={result.results.map((r) => ({
                      code: r.country_code,
                      name: pickName(locale, r.country_name, r.name_zh),
                      value: r.score,
                      importsUsd: r.latest_imports_usd,
                      yoyPct: r.latest_yoy_pct,
                      note: `${t("markets.col.grade")} ${r.grade} · ${r.region}`,
                    }))}
                  />
                )}
              </div>
            </Card>
          </div>

          {/* Selected market detail + country profile */}
          {selectedResult ? (
            <div className="grid gap-5 xl:grid-cols-[1.15fr_1fr]">
              <MarketDetailCard result={selectedResult} weights={result.weights} t={t} locale={locale} />
              <CountryProfilePanel countryCode={selectedResult.country_code} productId={result.product.id} fallbackName={pickName(locale, selectedResult.country_name, selectedResult.name_zh)} />
            </div>
          ) : null}

          {/* Methodology & sources */}
          <Card className="p-5">
            <Collapsible title={t("common.methodology")}>
              <p className="leading-6">{result.methodology}</p>
              <div className="mt-4">
                <div className="mb-1.5 text-xs font-semibold tracking-wide text-muted uppercase">{t("common.sources")}</div>
                <SourceList sources={result.sources} />
              </div>
              <p className="mt-3 text-xs text-muted">{t("common.generatedAt")}: {new Date(result.generated_at).toLocaleString(locale === "zh" ? "zh-CN" : "en-US")}</p>
            </Collapsible>
          </Card>
        </div>
      ) : null}

      {result && result.results.length === 0 ? (
        <Alert tone="warn">{t("common.empty")}</Alert>
      ) : null}
    </div>
  );
}

/* ------------------------------ Country picker ------------------------------ */

function CountryPicker({
  countries, loading, selected, onChange, locale, t,
}: {
  countries: Country[];
  loading: boolean;
  selected: string[];
  onChange: (next: string[]) => void;
  locale: "en" | "zh";
  t: TFunc;
}) {
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const boxRef = useRef<HTMLDivElement>(null);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return countries;
    return countries.filter((c) => [c.name_en, c.name_zh, c.code, c.region].some((v) => v?.toLowerCase().includes(q)));
  }, [countries, query]);

  const selectedSet = useMemo(() => new Set(selected), [selected]);

  useEffect(() => {
    if (!open) return;
    const onDoc = (e: MouseEvent) => {
      if (boxRef.current && !boxRef.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onDoc);
    return () => document.removeEventListener("mousedown", onDoc);
  }, [open]);

  const toggle = (code: string) => {
    onChange(selectedSet.has(code) ? selected.filter((c) => c !== code) : [...selected, code]);
  };

  const byCode = useMemo(() => new Map(countries.map((c) => [c.code, c])), [countries]);

  return (
    <div ref={boxRef} className="relative">
      <div className="flex min-h-9 flex-wrap items-center gap-1.5 rounded-lg border border-border bg-surface px-2.5 py-1.5">
        {selected.length === 0 ? (
          <span className="px-0.5 text-[13px] text-muted">{t("markets.allMarkets")}</span>
        ) : (
          selected.map((code) => {
            const c = byCode.get(code);
            return (
              <span key={code} className="inline-flex items-center gap-1 rounded-md bg-primary-soft py-0.5 pr-1 pl-2 text-xs font-semibold text-primary">
                {c ? pickName(locale, c.name_en, c.name_zh) : code}
                <button type="button" aria-label={`${t("markets.remove")} ${code}`} onClick={() => toggle(code)} className="flex h-4 w-4 cursor-pointer items-center justify-center rounded hover:bg-primary/15">
                  <X className="h-3 w-3" />
                </button>
              </span>
            );
          })
        )}
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          className="ml-auto inline-flex h-6 cursor-pointer items-center gap-1 rounded-md px-2 text-xs font-semibold text-primary hover:bg-primary-soft"
        >
          <Search className="h-3.5 w-3.5" /> {t("common.add")}
        </button>
      </div>
      {open ? (
        <div className="animate-in absolute z-30 mt-1.5 w-full rounded-xl border border-border bg-surface p-2 shadow-pop">
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-muted" />
            <input
              autoFocus
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t("markets.searchCountry")}
              className="h-8 w-full rounded-lg border border-border bg-surface-2 pr-2.5 pl-8 text-[13px] text-fg placeholder:text-muted focus:border-primary focus:outline-none"
            />
          </div>
          <div className="mt-1.5 max-h-56 overflow-y-auto">
            {loading ? (
              <div className="space-y-1.5 p-2">
                {Array.from({ length: 5 }).map((_, i) => <div key={i} className="skeleton h-6 w-full" />)}
              </div>
            ) : filtered.length === 0 ? (
              <div className="px-2 py-4 text-center text-xs text-muted">{t("common.noResults")}</div>
            ) : (
              filtered.map((c) => (
                <label key={c.code} className="flex cursor-pointer items-center gap-2.5 rounded-lg px-2 py-1.5 text-[13px] hover:bg-surface-2">
                  <input type="checkbox" checked={selectedSet.has(c.code)} onChange={() => toggle(c.code)} className="h-3.5 w-3.5 accent-[var(--primary)]" />
                  <span className="min-w-0 flex-1 truncate text-fg">{pickName(locale, c.name_en, c.name_zh)}</span>
                  <span className="shrink-0 font-mono text-[11px] text-muted">{c.code}</span>
                </label>
              ))
            )}
          </div>
          <div className="mt-1 flex items-center justify-between border-t border-border px-1 pt-2 text-xs text-muted">
            <span>{t("markets.selectedCount", { n: selected.length })}</span>
            <button type="button" onClick={() => setOpen(false)} className="cursor-pointer font-semibold text-primary hover:underline">{t("common.close")}</button>
          </div>
        </div>
      ) : null}
    </div>
  );
}

/* ------------------------------ Market detail ------------------------------ */

function MarketDetailCard({ result, weights, t, locale }: { result: MarketScoreResult; weights: MarketWeights; t: TFunc; locale: "en" | "zh" }) {
  const tokens = useChartTokens();

  const radarOption = useMemo<EChartsOption>(() => {
    const values = COMPONENT_KEYS.map((k) => result.components[k]?.normalized ?? 0);
    return {
      backgroundColor: "transparent",
      tooltip: { trigger: "item", ...tooltipStyle(tokens) },
      radar: {
        indicator: COMPONENT_KEYS.map((k) => ({ name: t(componentKey[k]), max: 100 })),
        radius: "64%",
        center: ["50%", "52%"],
        axisName: { color: tokens.muted, fontSize: 11 },
        splitLine: { lineStyle: { color: tokens.split } },
        splitArea: { areaStyle: { color: ["transparent", tokens.dark ? "rgba(255,255,255,0.015)" : "rgba(10,22,40,0.015)"] } },
        axisLine: { lineStyle: { color: tokens.split } },
      },
      series: [
        {
          type: "radar",
          symbolSize: 5,
          data: [
            {
              name: pickName(locale, result.country_name, result.name_zh),
              value: values.map((v) => Math.round(v * 10) / 10),
              areaStyle: { color: tokens.palette[0], opacity: 0.18 },
              lineStyle: { color: tokens.palette[0], width: 2 },
              itemStyle: { color: tokens.palette[0] },
            },
          ],
        },
      ],
    };
  }, [result, tokens, t, locale]);

  return (
    <Card className="p-5">
      <CardHeader
        title={
          <span className="flex flex-wrap items-center gap-2">
            {pickName(locale, result.country_name, result.name_zh)}
            <GradeBadge grade={result.grade} />
          </span>
        }
        subtitle={`${result.country_code} · ${result.region} · ${t("markets.col.rank")} #${result.rank}`}
        icon={<Building2 className="h-4.5 w-4.5" />}
        action={
          <div className="text-right">
            <div className="tnum text-2xl leading-8 font-semibold text-primary">{fmtScore(result.score)}</div>
            <div className="text-[11px] text-muted">/ 100</div>
          </div>
        }
      />

      <div className="mt-4 rounded-lg border-l-[3px] border-primary bg-surface-2 px-4 py-3">
        <div className="mb-1 text-[11px] font-semibold tracking-wide text-muted uppercase">{t("markets.explanation")}</div>
        <p className="text-[13.5px] leading-6 text-fg-2">{result.explanation}</p>
      </div>

      <div className="mt-4 grid gap-4 md:grid-cols-[minmax(0,260px)_1fr] md:items-center">
        <div>
          <div className="mb-1 text-[11px] font-semibold tracking-wide text-muted uppercase">{t("markets.radar")}</div>
          <EChart option={radarOption} height={260} ariaLabel={t("markets.radar")} />
        </div>
        <div className="space-y-2.5">
          {COMPONENT_KEYS.map((key) => {
            const c = result.components[key];
            if (!c) return null;
            return (
              <div key={key}>
                <div className="flex items-baseline justify-between gap-2 text-xs">
                  <span className="font-medium text-fg-2">
                    {t(componentKey[key])}
                    {c.missing_data ? <Badge tone="amber" className="ml-1.5">{t("markets.missing")}</Badge> : null}
                  </span>
                  <span className="tnum text-muted">
                    {fmtNumber(c.normalized, 0)} × {(c.weight * 100).toFixed(0)}% = <span className="font-semibold text-fg">+{fmtNumber(c.contribution, 1)}</span>
                  </span>
                </div>
                <ScoreBar value={c.normalized} tone={c.missing_data ? "amber" : "blue"} className="mt-1" />
              </div>
            );
          })}
        </div>
      </div>

      <div className="mt-5">
        <div className="mb-2 text-[11px] font-semibold tracking-wide text-muted uppercase">{t("markets.components")}</div>
        <div className="overflow-x-auto rounded-lg border border-border">
          <TableWrap>
            <thead>
              <tr>
                <Th>{t("markets.col.component")}</Th>
                <Th align="right">{t("markets.col.raw")}</Th>
                <Th align="right">{t("markets.col.normalized")}</Th>
                <Th align="right">{t("markets.col.weight")}</Th>
                <Th align="right">{t("markets.col.contribution")}</Th>
              </tr>
            </thead>
            <tbody>
              {COMPONENT_KEYS.map((key) => {
                const c = result.components[key];
                if (!c) return null;
                return (
                  <tr key={key} className="align-top">
                    <Td className="font-medium text-fg">
                      {t(componentKey[key])}
                      <div className="mt-0.5 max-w-xs text-[11.5px] leading-5 font-normal text-muted">{c.explanation}</div>
                    </Td>
                    <Td align="right" className="tnum whitespace-nowrap">{formatRaw(c)}</Td>
                    <Td align="right" className="tnum">{fmtNumber(c.normalized, 1)}</Td>
                    <Td align="right" className="tnum">{fmtNumber(c.weight * 100, 1)}%</Td>
                    <Td align="right" className="tnum font-semibold text-fg">{fmtNumber(c.contribution, 2)}</Td>
                  </tr>
                );
              })}
            </tbody>
          </TableWrap>
        </div>
        <p className="mt-2 text-[11.5px] text-muted">
          {COMPONENT_KEYS.map((k) => `${t(componentKey[k])} ${(weights[k] * 100).toFixed(0)}%`).join(" · ")}
        </p>
      </div>
    </Card>
  );
}

/* ------------------------------ Country profile ------------------------------ */

function CountryProfilePanel({ countryCode, productId, fallbackName }: { countryCode: string; productId: number; fallbackName: string }) {
  const { t, locale } = useI18n();
  const tokens = useChartTokens();
  const profile = useApi((signal) => api.markets.profile(countryCode, productId, signal), [countryCode, productId]);

  const seriesOption = useMemo<EChartsOption>(() => {
    const series = profile.data?.import_series ?? [];
    return {
      backgroundColor: "transparent",
      grid: { left: 6, right: 10, top: 12, bottom: 4, containLabel: true },
      tooltip: {
        trigger: "axis",
        axisPointer: { type: "shadow", shadowStyle: { color: tokens.dark ? "rgba(255,255,255,0.04)" : "rgba(10,22,40,0.04)" } },
        ...tooltipStyle(tokens),
        formatter: (params: unknown) => {
          const arr = params as { value?: number; name?: string }[];
          const p = arr?.[0];
          return p ? `<div style="font-weight:600">${escapeHtml(p.name)}</div><div>${escapeHtml(fmtUsd(p.value, locale, 3))}</div>` : "";
        },
      },
      xAxis: { type: "category", data: series.map((s) => String(s.year)), axisLine: { lineStyle: { color: tokens.axis } }, axisTick: { show: false }, axisLabel: { color: tokens.muted, fontSize: 10.5 } },
      yAxis: { type: "value", splitLine: { lineStyle: { color: tokens.split } }, axisLabel: { color: tokens.muted, fontSize: 10.5, formatter: (v: number) => fmtAxisShort(v) } },
      series: [
        {
          type: "bar",
          data: series.map((s) => s.value),
          barMaxWidth: 26,
          itemStyle: { color: tokens.palette[1], borderRadius: [4, 4, 0, 0] },
        },
      ],
    };
  }, [profile.data, tokens, locale]);

  return (
    <Card className="p-5">
      <CardHeader title={t("markets.profile")} subtitle={t("markets.profileSub")} icon={<MapPin className="h-4.5 w-4.5" />} />

      {profile.loading && !profile.data ? (
        <div className="mt-4 space-y-3">
          <div className="grid grid-cols-2 gap-2.5">
            {Array.from({ length: 6 }).map((_, i) => <Skeleton key={i} className="h-14 w-full rounded-lg" />)}
          </div>
          <Skeleton className="h-40 w-full rounded-lg" />
        </div>
      ) : profile.error ? (
        <div className="mt-4"><ErrorState error={profile.error} onRetry={profile.reload} compact /></div>
      ) : profile.data ? (
        <ProfileBody data={profile.data} seriesOption={seriesOption} fallbackName={fallbackName} t={t} locale={locale} />
      ) : null}
    </Card>
  );
}

function fmtAxisShort(v: number): string {
  const abs = Math.abs(v);
  if (abs >= 1e9) return `$${(v / 1e9).toFixed(abs >= 1e10 ? 0 : 1)}B`;
  if (abs >= 1e6) return `$${(v / 1e6).toFixed(abs >= 1e8 ? 0 : 1)}M`;
  if (abs >= 1e3) return `$${(v / 1e3).toFixed(0)}K`;
  return `$${v.toFixed(0)}`;
}

function ProfileBody({
  data, seriesOption, fallbackName, t, locale,
}: {
  data: MarketProfileResponse;
  seriesOption: EChartsOption;
  fallbackName: string;
  t: TFunc;
  locale: "en" | "zh";
}) {
  const c = data.country;
  const name = pickName(locale, c.name_en, c.name_zh) || fallbackName;
  const facts: { label: string; value: string }[] = [
    { label: t("markets.profile.gdp"), value: c.latest_gdp_usd != null ? fmtUsd(c.latest_gdp_usd) : "—" },
    { label: t("markets.profile.gdpPerCapita"), value: c.latest_gdp_per_capita_usd != null ? fmtUsd(c.latest_gdp_per_capita_usd, locale, 0) : "—" },
    { label: t("markets.profile.population"), value: c.latest_population != null ? fmtInt(c.latest_population, locale) : "—" },
    { label: t("markets.profile.inflation"), value: c.latest_inflation_pct != null ? `${fmtNumber(c.latest_inflation_pct, 1)}%` : "—" },
    { label: t("markets.profile.internet"), value: c.latest_internet_pct != null ? `${fmtNumber(c.latest_internet_pct, 1)}%` : "—" },
    { label: t("markets.profile.capital"), value: c.capital || "—" },
  ];

  return (
    <div className="mt-4 space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-[15px] font-semibold text-fg">{name}</span>
        <Badge tone="neutral">{c.code}</Badge>
        <Badge tone="blue">{c.region}</Badge>
        {c.income_level ? <Badge tone="teal">{c.income_level}</Badge> : null}
        {c.latest_year ? <span className="text-[11.5px] text-muted">{t("markets.profile.latestYear")}: {c.latest_year}</span> : null}
      </div>

      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
        {facts.map((f) => (
          <div key={f.label} className="rounded-lg border border-border bg-surface-2 px-3 py-2.5">
            <div className="text-[11px] leading-4 font-medium text-muted">{f.label}</div>
            <div className="tnum mt-1 truncate text-[15px] font-semibold text-fg" title={f.value}>{f.value}</div>
          </div>
        ))}
      </div>

      {data.import_series.length > 0 ? (
        <div>
          <div className="mb-1 text-[11px] font-semibold tracking-wide text-muted uppercase">
            {t("markets.profile.importSeries", { product: data.product ? pickName(locale, data.product.name_en, data.product.name_zh) : "" })}
          </div>
          <EChart option={seriesOption} height={200} ariaLabel={t("markets.importsByYear")} />
        </div>
      ) : (
        <Alert tone="info">{t("markets.profile.noTrade")}</Alert>
      )}

      {data.top_products.length > 0 ? (
        <div>
          <div className="mb-1.5 text-[11px] font-semibold tracking-wide text-muted uppercase">{t("markets.profile.topProducts")}</div>
          <ul className="divide-y divide-border rounded-lg border border-border">
            {data.top_products.slice(0, 6).map((p) => (
              <li key={p.product_id} className="flex items-center justify-between gap-3 px-3 py-2 text-[13px]">
                <span className="min-w-0 truncate">
                  <span className="font-medium text-fg">{pickName(locale, p.name_en, p.name_zh)}</span>
                  <span className="ml-1.5 font-mono text-[11px] text-muted">HS {p.hs_code}</span>
                </span>
                <span className="tnum shrink-0 font-semibold text-fg-2">{fmtUsd(p.latest_imports_usd)} <span className="text-[11px] font-normal text-muted">{p.latest_year}</span></span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {data.sources.length > 0 ? (
        <Collapsible title={t("common.sources")}>
          <SourceList sources={data.sources} />
        </Collapsible>
      ) : null}
    </div>
  );
}
