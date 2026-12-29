"use client";

import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import {
  Activity, AlertTriangle, BarChart3, BookOpen, CheckCircle2, Clock, Database, Download, Gauge, Info, LineChart as LineChartIcon,
  Play, ShieldAlert, Sparkles, Target, TrendingUp,
} from "lucide-react";
import type { EChartsOption } from "echarts";
import { EChart, escapeHtml, tooltipStyle, useChartTokens } from "@/components/charts/EChart";
import { ForecastChart } from "@/components/charts/ForecastChart";
import { useI18n } from "@/components/providers";
import {
  Alert, Badge, Button, Card, CardHeader, Collapsible, EmptyState, ErrorState, Field, LoadingBlock, ScoreBar, Select, SourceList,
  TableWrap, Td, Th,
} from "@/components/ui";
import { api, describeError, saveBlob } from "@/lib/api";
import { useApi } from "@/lib/hooks";
import { fmtDateTime, fmtInt, fmtNumber, fmtPct, fmtUsd, pickName } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { ForecastModel, ForecastResponse, ModelPerformance } from "@/lib/types";

type TFunc = ReturnType<typeof useI18n>["t"];

export default function ForecastPage() {
  const { t } = useI18n();
  return (
    <Suspense fallback={<Card className="mx-auto max-w-lg"><LoadingBlock rows={3} label={t("common.loading")} /></Card>}>
      <ForecastInner />
    </Suspense>
  );
}

function ForecastInner() {
  const { t, locale } = useI18n();
  const searchParams = useSearchParams();
  const options = useApi((signal) => api.forecast.options(signal), []);
  const perf = useApi((signal) => api.forecast.modelPerformance(signal), []);

  const paramProduct = Number(searchParams.get("product")) || null;
  const paramMarket = searchParams.get("market") || null;

  const [productId, setProductId] = useState<number | null>(paramProduct);
  const [countryCode, setCountryCode] = useState<string>(paramMarket ?? "");
  const [model, setModel] = useState<ForecastModel>("best");
  const [horizon, setHorizon] = useState(3);

  const [result, setResult] = useState<ForecastResponse | null>(null);
  const [running, setRunning] = useState(false);
  const [runError, setRunError] = useState<unknown>(null);
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState<unknown>(null);
  const abortRef = useRef<AbortController | null>(null);

  const data = options.data;

  // Initialise defaults from options.
  useEffect(() => {
    if (!data) return;
    if (productId == null || !data.products.some((p) => p.id === productId)) {
      setProductId(data.products[0]?.id ?? null);
    }
  }, [data, productId]);

  useEffect(() => {
    if (!data) return;
    if (!countryCode) {
      const preferred = (paramMarket && data.markets.find((m) => m.code === paramMarket && m.has_data)) || data.markets.find((m) => m.has_data) || data.markets[0];
      if (preferred) setCountryCode(preferred.code);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data]);

  // If the product changes and the current market has no data for anything, keep the selection (API validates).
  const run = useCallback(
    async (override?: { product_id?: number | null; country_code?: string; model?: ForecastModel; horizon?: number }) => {
      const pid = override?.product_id ?? productId;
      const cc = override?.country_code ?? countryCode;
      const md = override?.model ?? model;
      const hz = override?.horizon ?? horizon;
      if (!pid || !cc) return;
      abortRef.current?.abort();
      const ctrl = new AbortController();
      abortRef.current = ctrl;
      setRunning(true);
      setRunError(null);
      setExportError(null);
      try {
        const res = await api.forecast.run({ product_id: pid, country_code: cc, model: md, horizon: hz }, ctrl.signal);
        if (ctrl.signal.aborted) return;
        setResult(res);
      } catch (err) {
        if (err && typeof err === "object" && (err as { name?: string }).name === "AbortError") return;
        setRunError(err);
      } finally {
        if (abortRef.current === ctrl) setRunning(false);
      }
    },
    [productId, countryCode, model, horizon],
  );

  useEffect(() => () => abortRef.current?.abort(), []);

  const onExport = async () => {
    if (!result) return;
    setExporting(true);
    setExportError(null);
    try {
      const { blob, filename } = await api.forecast.exportCsv({
        product_id: result.product.id,
        country_code: result.country.code,
        model: result.model_used,
        horizon: result.forecast.length || horizon,
      });
      saveBlob(blob, filename);
    } catch (err) {
      setExportError(err);
    } finally {
      setExporting(false);
    }
  };

  const selectedMarket = useMemo(() => data?.markets.find((m) => m.code === countryCode) ?? null, [data, countryCode]);
  const selectedModel = useMemo(() => data?.models.find((m) => m.key === model) ?? null, [data, model]);

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-fg sm:text-[28px] sm:leading-9">{t("forecast.title")}</h1>
        <p className="mt-1.5 max-w-3xl text-sm leading-6 text-muted">{t("forecast.subtitle")}</p>
      </div>

      {/* Configuration */}
      <Card className="p-5">
        {options.loading && !options.data ? (
          <LoadingBlock rows={2} label={t("common.loading")} />
        ) : options.error ? (
          <ErrorState error={options.error} onRetry={options.reload} compact />
        ) : !data || data.products.length === 0 ? (
          <EmptyState icon={<TrendingUp className="h-5 w-5" />} title={t("common.empty")} />
        ) : (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              run();
            }}
            className="space-y-4"
          >
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
              <Field label={t("forecast.product")} htmlFor="fc-product" required>
                <Select id="fc-product" value={productId ?? ""} onChange={(e) => setProductId(Number(e.target.value) || null)}>
                  {data.products.map((p) => (
                    <option key={p.id} value={p.id}>HS {p.hs_code} · {pickName(locale, p.name_en, p.name_zh)}</option>
                  ))}
                </Select>
              </Field>
              <Field label={t("forecast.market")} htmlFor="fc-market" required>
                <Select id="fc-market" value={countryCode} onChange={(e) => setCountryCode(e.target.value)}>
                  {data.markets.map((m) => (
                    <option key={m.code} value={m.code}>
                      {pickName(locale, m.name_en, m.name_zh)} ({m.code}){m.has_data ? "" : ` — ${t("forecast.noDataMarket")}`}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label={t("forecast.model")} htmlFor="fc-model">
                <Select id="fc-model" value={model} onChange={(e) => setModel(e.target.value as ForecastModel)}>
                  {data.models.map((m) => (
                    <option key={m.key} value={m.key}>{m.key === "best" ? `${m.label} ★` : m.label}</option>
                  ))}
                </Select>
              </Field>
              <Field label={t("forecast.horizon")} htmlFor="fc-horizon" hint={t("forecast.horizonHint")}>
                <Select id="fc-horizon" value={horizon} onChange={(e) => setHorizon(Number(e.target.value))}>
                  {[1, 2, 3, 4, 5].map((y) => (
                    <option key={y} value={y}>{t("forecast.horizonYears", { n: y })}</option>
                  ))}
                </Select>
              </Field>
            </div>
            <div className="flex flex-col gap-3 border-t border-border pt-4 sm:flex-row sm:items-center sm:justify-between">
              <p className="text-xs leading-5 text-muted">
                {selectedModel ? <><span className="font-semibold text-fg-2">{selectedModel.label}:</span> {selectedModel.description}</> : null}
                {selectedMarket && !selectedMarket.has_data ? <span className="mt-1 block text-warn">{t("forecast.noDataMarket")}: {pickName(locale, selectedMarket.name_en, selectedMarket.name_zh)}</span> : null}
              </p>
              <div className="flex shrink-0 items-center gap-2">
                {result ? (
                  <Button type="button" variant="secondary" onClick={onExport} loading={exporting}>
                    {!exporting ? <Download className="h-4 w-4" /> : null}
                    {exporting ? t("forecast.downloading") : t("forecast.downloadCsv")}
                  </Button>
                ) : null}
                <Button type="submit" size="lg" loading={running}>
                  {!running ? <Play className="h-4 w-4" /> : null}
                  {running ? t("forecast.running") : t("forecast.run")}
                </Button>
              </div>
            </div>
          </form>
        )}
      </Card>

      {runError ? <ErrorState error={runError} onRetry={() => run()} title={t("common.errorTitle")} compact /> : null}
      {exportError ? <Alert tone="danger">{describeError(exportError)}</Alert> : null}

      {running && !result ? <ForecastSkeleton /> : null}

      {!result && !running && !runError && data ? (
        <Card>
          <EmptyState icon={<LineChartIcon className="h-5 w-5" />} title={t("forecast.empty")} />
        </Card>
      ) : null}

      {result ? (
        <div className={cn("space-y-5 transition-opacity", running && "opacity-60")} aria-busy={running}>
          <ForecastResult data={result} t={t} locale={locale} />
        </div>
      ) : null}

      {perf.data ? <GlobalPerformance perf={perf.data} t={t} locale={locale} /> : null}
      {perf.error ? <ErrorState error={perf.error} onRetry={perf.reload} title={t("forecast.global.title")} compact /> : null}
    </div>
  );
}

function ForecastSkeleton() {
  return (
    <div className="space-y-5" role="status" aria-live="polite">
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <Card key={i} className="space-y-3 p-5">
            <div className="skeleton h-3 w-20" />
            <div className="skeleton h-7 w-24" />
            <div className="skeleton h-3 w-28" />
          </Card>
        ))}
      </div>
      <Card className="space-y-3 p-5">
        <div className="skeleton h-4 w-40" />
        <div className="skeleton h-[360px] w-full rounded-lg" />
      </Card>
    </div>
  );
}

/* ------------------------------ Result ------------------------------ */

function ForecastResult({ data, t, locale }: { data: ForecastResponse; t: TFunc; locale: "en" | "zh" }) {
  const first = data.forecast[0];
  const last = data.forecast[data.forecast.length - 1];
  const firstHist = data.history.length ? data.history[data.history.length - 1] : null;
  const direction = first && firstHist ? (first.value >= firstHist.value ? "up" : "down") : null;
  const growthPct = first && firstHist && firstHist.value > 0 ? ((first.value - firstHist.value) / firstHist.value) * 100 : null;
  const cagr =
    last && firstHist && firstHist.value > 0 && data.forecast.length > 0
      ? ((Math.pow(last.value / firstHist.value, 1 / data.forecast.length) - 1) * 100)
      : null;

  return (
    <>
      {/* Summary */}
      <Card className="overflow-hidden">
        <div className="flex flex-col gap-4 p-5 lg:flex-row lg:items-start lg:justify-between">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-lg font-semibold tracking-tight text-fg">{t("forecast.result")}</h2>
              <Badge tone={data.cached ? "neutral" : "green"} dot>{data.cached ? t("forecast.cached") : t("common.live")}</Badge>
            </div>
            <p className="mt-1 text-sm text-muted">
              {pickName(locale, data.product.name_en, data.product.name_zh)} <span className="font-mono text-xs">HS {data.product.hs_code}</span>
              {" → "}
              {pickName(locale, data.country.name_en, data.country.name_zh)} <span className="font-mono text-xs">({data.country.code})</span>
            </p>
            <div className="mt-3 flex flex-wrap items-center gap-2 text-xs">
              <Badge tone="blue">{t("forecast.modelUsed")}: {data.model_label} <span className="ml-1 font-mono opacity-70">({data.model_used})</span></Badge>
              {data.model_requested !== "best" && data.model_requested !== data.model_used ? (
                <Badge tone="amber">{t("forecast.modelRequested")}: {data.model_requested}</Badge>
              ) : null}
              <span className="text-muted">{fmtDateTime(data.generated_at, locale)}</span>
            </div>
          </div>
          {first ? (
            <div className="shrink-0 rounded-xl border border-border bg-surface-2 px-4 py-3 lg:min-w-64">
              <div className="text-[11px] font-semibold tracking-wide text-muted uppercase">{first.year} {t("forecast.chart.forecast")}</div>
              <div className="mt-1 flex items-baseline gap-2">
                <span className="tnum text-2xl font-semibold tracking-tight text-fg">{fmtUsd(first.value)}</span>
                {growthPct != null ? (
                  <span className={cn("tnum text-[13px] font-semibold", direction === "up" ? "text-success" : "text-danger")}>
                    {fmtPct(growthPct, 1, true)}
                  </span>
                ) : null}
              </div>
              <div className="tnum mt-1 text-xs text-muted">
                90%: {fmtUsd(first.lower)} – {fmtUsd(first.upper)}
              </div>
            </div>
          ) : null}
        </div>
        <div className="grid gap-px border-t border-border bg-border sm:grid-cols-3">
          <div className="bg-surface px-5 py-3">
            <div className="text-[11px] font-medium tracking-wide text-muted uppercase">{t("forecast.chart.interval")}</div>
            <div className="tnum mt-0.5 text-[13px] font-semibold text-fg-2">
              {data.uncertainty.supported ? t("forecast.uncertainty.supported") : t("forecast.uncertainty.unsupported")}
            </div>
            <div className="mt-0.5 text-[11.5px] leading-5 text-muted">{data.uncertainty.method}</div>
          </div>
          <div className="bg-surface px-5 py-3">
            <div className="text-[11px] font-medium tracking-wide text-muted uppercase">{t("forecast.global.train")} → {t("forecast.chart.forecast")}</div>
            <div className="tnum mt-0.5 text-[13px] font-semibold text-fg-2">
              {data.history.length ? `${data.history[0].year} – ${data.history[data.history.length - 1].year}` : "—"}
              {" → "}
              {data.forecast.length ? `${data.forecast[0].year} – ${data.forecast[data.forecast.length - 1].year}` : "—"}
            </div>
            <div className="mt-0.5 text-[11.5px] leading-5 text-muted">
              {t("forecast.horizon")}: {t("forecast.horizonYears", { n: data.forecast.length })}
              {cagr != null ? ` · CAGR ${fmtPct(cagr, 1, true)}` : ""}
            </div>
          </div>
          <div className="bg-surface px-5 py-3">
            <div className="text-[11px] font-medium tracking-wide text-muted uppercase">{t("forecast.global.selectedModel")}</div>
            <div className="tnum mt-0.5 text-[13px] font-semibold text-fg-2">
              {firstHist ? `${fmtUsd(firstHist.value)} (${firstHist.year})` : "—"}
            </div>
            <div className="mt-0.5 text-[11.5px] leading-5 text-muted">{t("forecast.chart.history")} · USD</div>
          </div>
        </div>
      </Card>

      {/* Chart + metrics */}
      <div className="grid gap-5 xl:grid-cols-[1.6fr_1fr]">
        <Card className="p-5">
          <CardHeader title={t("forecast.chart.forecast")} subtitle={`${t("forecast.chart.history")} · ${t("forecast.chart.interval")}`} icon={<LineChartIcon className="h-4.5 w-4.5" />} />
          <div className="mt-3">
            <ForecastChart data={data} height={380} />
          </div>
          <p className="mt-2 text-[11.5px] leading-5 text-muted">
            {t("dash.map.legend")}: USD · {t("forecast.chart.interval")} = 90% ({data.uncertainty.supported ? t("forecast.uncertainty.supported") : t("forecast.uncertainty.unsupported")})
          </p>

          <div className="mt-5">
            <div className="mb-2 text-[11px] font-semibold tracking-wide text-muted uppercase">{t("forecast.forecastTable")}</div>
            <div className="overflow-x-auto rounded-lg border border-border">
              <TableWrap>
                <thead>
                  <tr>
                    <Th>{t("forecast.forecastTable.year")}</Th>
                    <Th align="right">{t("forecast.forecastTable.value")}</Th>
                    <Th align="right">{t("forecast.forecastTable.lower")}</Th>
                    <Th align="right">{t("forecast.forecastTable.upper")}</Th>
                  </tr>
                </thead>
                <tbody>
                  {data.forecast.map((f) => (
                    <tr key={f.year}>
                      <Td className="tnum font-semibold text-fg">{f.year}</Td>
                      <Td align="right" className="tnum font-semibold text-fg">{fmtUsd(f.value)}</Td>
                      <Td align="right" className="tnum text-muted">{fmtUsd(f.lower)}</Td>
                      <Td align="right" className="tnum text-muted">{fmtUsd(f.upper)}</Td>
                    </tr>
                  ))}
                </tbody>
              </TableWrap>
            </div>
          </div>
        </Card>

        <div className="space-y-5">
          <Card className="p-5">
            <CardHeader title={t("forecast.metrics.title")} subtitle={t("forecast.metrics.hint")} icon={<Gauge className="h-4.5 w-4.5" />} />
            <div className="mt-4 grid grid-cols-3 gap-3">
              <MetricBox label={t("forecast.metrics.mae")} value={data.metrics.mae != null ? fmtUsd(data.metrics.mae) : "—"} />
              <MetricBox label={t("forecast.metrics.rmse")} value={data.metrics.rmse != null ? fmtUsd(data.metrics.rmse) : "—"} />
              <MetricBox label={t("forecast.metrics.wape")} value={data.metrics.wape_pct != null ? `${fmtNumber(data.metrics.wape_pct, 1)}%` : "—"} />
            </div>
            {data.metrics.wape_pct != null ? (
              <div className="mt-4">
                <div className="mb-1 flex items-center justify-between text-xs">
                  <span className="text-muted">{t("forecast.metrics.wape")}</span>
                  <span className="tnum font-semibold text-fg">{fmtNumber(data.metrics.wape_pct, 1)}%</span>
                </div>
                <ScoreBar value={Math.max(0, 100 - data.metrics.wape_pct)} tone={data.metrics.wape_pct <= 10 ? "teal" : data.metrics.wape_pct <= 25 ? "amber" : "red"} />
                <p className="mt-1 text-[11px] text-muted">100 − WAPE (higher is better, capped at 0–100)</p>
              </div>
            ) : null}
          </Card>

          <Card className="p-5">
            <CardHeader title={t("forecast.uncertainty")} subtitle={t("forecast.uncertainty.level", { level: data.uncertainty.level })} icon={<ShieldAlert className="h-4.5 w-4.5" />} />
            <div className="mt-3 flex items-start gap-2.5 rounded-lg border border-border bg-surface-2 px-3.5 py-3">
              {data.uncertainty.supported ? (
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-success" />
              ) : (
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-warn" />
              )}
              <div className="text-[12.5px] leading-5">
                <div className="font-semibold text-fg">{data.uncertainty.supported ? t("forecast.uncertainty.supported") : t("forecast.uncertainty.unsupported")}</div>
                <div className="mt-0.5 text-muted"><span className="font-medium text-fg-2">{t("forecast.uncertainty.method")}:</span> {data.uncertainty.method}</div>
              </div>
            </div>
          </Card>

          {data.feature_importance && data.feature_importance.length > 0 ? (
            <FeatureImportance items={data.feature_importance} title={t("forecast.features")} />
          ) : (
            <Card className="p-5">
              <CardHeader title={t("forecast.features")} icon={<Sparkles className="h-4.5 w-4.5" />} />
              <p className="mt-2 text-[13px] leading-6 text-muted">{t("forecast.features.empty")}</p>
            </Card>
          )}
        </div>
      </div>

      {/* Backtest + interpretation */}
      <div className="grid gap-5 xl:grid-cols-[1.3fr_1fr]">
        <Card className="overflow-hidden">
          <div className="p-5 pb-4">
            <CardHeader title={t("forecast.backtest")} subtitle={t("forecast.metrics.hint")} icon={<Activity className="h-4.5 w-4.5" />} />
          </div>
          {data.backtest.length === 0 ? (
            <EmptyState icon={<BarChart3 className="h-5 w-5" />} title={t("forecast.backtest.empty")} />
          ) : (
            <>
              <BacktestChart data={data} t={t} locale={locale} />
              <div className="border-t border-border">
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
                    {data.backtest.map((b) => {
                      const errPct = b.actual !== 0 ? ((b.predicted - b.actual) / Math.abs(b.actual)) * 100 : null;
                      return (
                        <tr key={b.year}>
                          <Td className="tnum font-semibold text-fg">{b.year}</Td>
                          <Td align="right" className="tnum">{fmtUsd(b.actual)}</Td>
                          <Td align="right" className="tnum">{fmtUsd(b.predicted)}</Td>
                          <Td align="right" className={cn("tnum font-medium", errPct != null && (Math.abs(errPct) <= 10 ? "text-success" : Math.abs(errPct) <= 25 ? "text-warn" : "text-danger"))}>
                            {errPct != null ? fmtPct(errPct, 1, true) : "—"}
                          </Td>
                        </tr>
                      );
                    })}
                  </tbody>
                </TableWrap>
              </div>
            </>
          )}
        </Card>

        <div className="space-y-5">
          <Card className="p-5">
            <CardHeader title={t("forecast.interpretation")} icon={<BookOpen className="h-4.5 w-4.5" />} />
            <p className="mt-3 text-[13.5px] leading-6 text-fg-2">{data.interpretation}</p>
          </Card>
          {data.limitations.length > 0 ? (
            <Card className="p-5">
              <div className="flex items-center gap-2 text-[13px] font-semibold text-warn">
                <Info className="h-4 w-4" /> {t("common.limitations")}
              </div>
              <ul className="mt-2.5 space-y-2">
                {data.limitations.map((l, i) => (
                  <li key={i} className="flex gap-2.5 text-[13px] leading-6 text-fg-2">
                    <span className="mt-2 h-1 w-1 shrink-0 rounded-full bg-warn" aria-hidden />
                    <span>{l}</span>
                  </li>
                ))}
              </ul>
            </Card>
          ) : null}
          {data.sources.length > 0 ? (
            <Card className="p-5">
              <div className="mb-2 text-xs font-semibold tracking-wide text-muted uppercase">{t("common.sources")}</div>
              <SourceList sources={data.sources} />
            </Card>
          ) : null}
        </div>
      </div>

      {/* Model comparison */}
      {data.model_comparison.length > 0 ? (
        <Card className="overflow-hidden">
          <div className="p-5 pb-4">
            <CardHeader title={t("forecast.comparison")} subtitle={t("forecast.global.subtitle")} icon={<BarChart3 className="h-4.5 w-4.5" />} />
          </div>
          <TableWrap>
            <thead>
              <tr>
                <Th>{t("forecast.comparison.rank")}</Th>
                <Th>{t("forecast.comparison.model")}</Th>
                <Th align="right">{t("forecast.global.mae")}</Th>
                <Th align="right">{t("forecast.global.rmse")}</Th>
                <Th align="right">{t("forecast.global.wape")}</Th>
                <Th align="right">{t("forecast.selected")}</Th>
              </tr>
            </thead>
            <tbody>
              {[...data.model_comparison]
                .sort((a, b) => (a.rank ?? 999) - (b.rank ?? 999))
                .map((m) => (
                  <tr key={m.model} className={cn(m.is_selected && "bg-primary-soft/40")}>
                    <Td className="tnum font-semibold text-muted">{m.rank ?? "—"}</Td>
                    <Td>
                      <span className="font-semibold text-fg">{m.label}</span>
                      <span className="ml-1.5 font-mono text-[11px] text-muted">{m.model}</span>
                    </Td>
                    <Td align="right" className="tnum">{m.mae != null ? fmtUsd(m.mae) : "—"}</Td>
                    <Td align="right" className="tnum">{m.rmse != null ? fmtUsd(m.rmse) : "—"}</Td>
                    <Td align="right" className={cn("tnum font-medium", m.is_selected && "text-primary")}>{m.wape_pct != null ? `${fmtNumber(m.wape_pct, 1)}%` : "—"}</Td>
                    <Td align="right">
                      {m.is_selected ? <Badge tone="green"><CheckCircle2 className="h-3 w-3" /> {t("forecast.selected")}</Badge> : <span className="text-muted">—</span>}
                    </Td>
                  </tr>
                ))}
            </tbody>
          </TableWrap>
        </Card>
      ) : null}
    </>
  );
}

function MetricBox({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg border border-border bg-surface-2 px-3 py-2.5">
      <div className="text-[10.5px] leading-4 font-medium text-muted">{label}</div>
      <div className="tnum mt-1 truncate text-[15px] font-semibold text-fg" title={value}>{value}</div>
    </div>
  );
}

function BacktestChart({ data, t, locale }: { data: ForecastResponse; t: TFunc; locale: string }) {
  const tokens = useChartTokens();
  const option = useMemo<EChartsOption>(() => {
    const years = data.backtest.map((b) => String(b.year));
    return {
      backgroundColor: "transparent",
      legend: { top: 8, right: 12, itemWidth: 12, itemHeight: 8, icon: "roundRect", textStyle: { color: tokens.muted, fontSize: 11 } },
      grid: { left: 14, right: 18, top: 40, bottom: 8, containLabel: true },
      tooltip: {
        trigger: "axis",
        axisPointer: { type: "shadow", shadowStyle: { color: tokens.dark ? "rgba(255,255,255,0.04)" : "rgba(10,22,40,0.04)" } },
        ...tooltipStyle(tokens),
        formatter: (params: unknown) => {
          const arr = params as { seriesName?: string; value?: number; axisValue?: string }[];
          if (!arr?.length) return "";
          const rows = [`<div style="font-weight:600;margin-bottom:3px">${escapeHtml(arr[0].axisValue ?? "")}</div>`];
          for (const p of arr) rows.push(`<div>${escapeHtml(p.seriesName ?? "")}: <b>${escapeHtml(fmtUsd(Number(p.value), locale, 3))}</b></div>`);
          return rows.join("");
        },
      },
      xAxis: { type: "category", data: years, axisLine: { lineStyle: { color: tokens.axis } }, axisTick: { show: false }, axisLabel: { color: tokens.muted, fontSize: 11 } },
      yAxis: { type: "value", scale: true, splitLine: { lineStyle: { color: tokens.split } }, axisLabel: { color: tokens.muted, fontSize: 11, formatter: (v: number) => fmtShortUsd(v) } },
      series: [
        {
          name: t("forecast.backtest.actual"),
          type: "bar",
          data: data.backtest.map((b) => b.actual),
          barMaxWidth: 26,
          itemStyle: { color: tokens.palette[0], borderRadius: [4, 4, 0, 0] },
        },
        {
          name: t("forecast.backtest.predicted"),
          type: "bar",
          data: data.backtest.map((b) => b.predicted),
          barMaxWidth: 26,
          itemStyle: { color: tokens.palette[1], borderRadius: [4, 4, 0, 0] },
        },
      ],
    };
  }, [data, tokens, t, locale]);
  return <EChart option={option} height={250} ariaLabel={t("forecast.backtest")} />;
}

function fmtShortUsd(v: number): string {
  const abs = Math.abs(v);
  if (abs >= 1e9) return `$${(v / 1e9).toFixed(1)}B`;
  if (abs >= 1e6) return `$${(v / 1e6).toFixed(1)}M`;
  if (abs >= 1e3) return `$${(v / 1e3).toFixed(0)}K`;
  return `$${v.toFixed(0)}`;
}

function FeatureImportance({ items, title }: { items: { feature: string; importance: number }[]; title: string }) {
  const sorted = [...items].sort((a, b) => b.importance - a.importance);
  const max = Math.max(...sorted.map((i) => i.importance), 1e-9);
  return (
    <Card className="p-5">
      <CardHeader title={title} icon={<Sparkles className="h-4.5 w-4.5" />} />
      <ul className="mt-3 space-y-2">
        {sorted.map((f) => (
          <li key={f.feature}>
            <div className="mb-1 flex items-baseline justify-between gap-2 text-xs">
              <span className="truncate font-mono text-[11.5px] text-fg-2">{f.feature}</span>
              <span className="tnum shrink-0 font-semibold text-fg">{fmtNumber(f.importance, 2)}</span>
            </div>
            <div className="h-1.5 overflow-hidden rounded-full bg-surface-3">
              <div className="h-full rounded-full bg-gradient-to-r from-[var(--primary)] to-[var(--accent)]" style={{ width: `${Math.max(2, (f.importance / max) * 100)}%` }} />
            </div>
          </li>
        ))}
      </ul>
    </Card>
  );
}

/* ------------------------------ Global performance ------------------------------ */

function GlobalPerformance({ perf, t, locale }: { perf: ModelPerformance; t: TFunc; locale: string }) {
  const params = Object.entries(perf.xgboost_params ?? {});
  return (
    <Card className="overflow-hidden">
      <div className="flex flex-col gap-3 p-5 pb-4 lg:flex-row lg:items-start lg:justify-between">
        <CardHeader title={t("forecast.global.title")} subtitle={t("forecast.global.subtitle")} icon={<Target className="h-4.5 w-4.5" />} />
        <Badge tone="blue" className="self-start">{t("forecast.global.selectedModel")}: {perf.selected_model}</Badge>
      </div>

      {/* Dataset summary */}
      <div className="grid gap-px border-y border-border bg-border sm:grid-cols-2 lg:grid-cols-4">
        <PerfFact icon={<Database className="h-4 w-4" />} label={t("forecast.global.dataset")} value={`${fmtInt(perf.dataset.observations, locale)} ${t("forecast.global.observations").toLowerCase()}`} sub={`${perf.dataset.series} ${t("forecast.global.series").toLowerCase()}`} />
        <PerfFact icon={<TrendingUp className="h-4 w-4" />} label={t("forecast.global.years")} value={`${perf.dataset.year_min} – ${perf.dataset.year_max}`} />
        <PerfFact icon={<Clock className="h-4 w-4" />} label={t("forecast.global.train")} value={perf.dataset.train_years} sub={`${t("forecast.global.validation")}: ${perf.dataset.validation_years}`} />
        <PerfFact icon={<ShieldAlert className="h-4 w-4" />} label={t("forecast.global.test")} value={perf.dataset.test_years} />
      </div>

      <div className="p-5">
        <div className="mb-3 text-xs text-muted">
          <span className="font-semibold text-fg-2">{t("forecast.global.target")}:</span> <span className="font-mono">{perf.target}</span>
          {" · "}
          {fmtDateTime(perf.generated_at, locale)}
        </div>

        <div className="overflow-x-auto rounded-lg border border-border">
          <TableWrap>
            <thead>
              <tr>
                <Th>{t("forecast.global.col.rank")}</Th>
                <Th>{t("forecast.global.col.model")}</Th>
                <Th align="right" colSpan={3} className="border-l border-border text-center">{t("forecast.global.col.validation")}</Th>
                <Th align="right" colSpan={3} className="border-l border-border text-center">{t("forecast.global.col.test")}</Th>
              </tr>
              <tr>
                <Th />
                <Th />
                <Th align="right" className="border-l border-border">{t("forecast.global.wape")}</Th>
                <Th align="right">{t("forecast.global.mae")}</Th>
                <Th align="right">{t("forecast.global.rmse")}</Th>
                <Th align="right" className="border-l border-border">{t("forecast.global.wape")}</Th>
                <Th align="right">{t("forecast.global.mae")}</Th>
                <Th align="right">{t("forecast.global.rmse")}</Th>
              </tr>
            </thead>
            <tbody>
              {[...perf.models]
                .sort((a, b) => a.rank - b.rank)
                .map((m) => (
                  <tr key={m.model} className={cn(m.selected && "bg-primary-soft/40")}>
                    <Td className="tnum font-semibold text-muted">{m.rank}</Td>
                    <Td>
                      <span className="font-semibold text-fg">{m.label}</span>
                      <span className="ml-1.5 font-mono text-[11px] text-muted">{m.model}</span>
                      {m.selected ? <Badge tone="green" className="ml-2">{t("forecast.selected")}</Badge> : null}
                    </Td>
                    <Td align="right" className="tnum border-l border-border font-semibold text-fg">{fmtNumber(m.validation.wape_pct, 1)}%</Td>
                    <Td align="right" className="tnum text-muted">{fmtInt(m.validation.mae, locale)}</Td>
                    <Td align="right" className="tnum text-muted">{fmtInt(m.validation.rmse, locale)}</Td>
                    <Td align="right" className={cn("tnum border-l border-border font-semibold", m.selected ? "text-primary" : "text-fg")}>{fmtNumber(m.test.wape_pct, 1)}%</Td>
                    <Td align="right" className="tnum text-muted">{fmtInt(m.test.mae, locale)}</Td>
                    <Td align="right" className="tnum text-muted">{fmtInt(m.test.rmse, locale)}</Td>
                  </tr>
                ))}
            </tbody>
          </TableWrap>
        </div>
        <p className="mt-2 text-[11.5px] text-muted">
          MAE / RMSE in USD import value. WAPE = Σ|actual − predicted| / Σ|actual| · n = {perf.models.map((m) => `${m.model}: ${m.test.n}`).join(", ")} (test)
        </p>

        <div className="mt-5 grid gap-5 lg:grid-cols-2">
          {perf.feature_columns.length > 0 ? (
            <div>
              <div className="mb-2 text-[11px] font-semibold tracking-wide text-muted uppercase">{t("forecast.global.features")} ({perf.feature_columns.length})</div>
              <div className="flex flex-wrap gap-1.5">
                {perf.feature_columns.map((f) => (
                  <span key={f} className="rounded-md border border-border bg-surface-2 px-2 py-0.5 font-mono text-[11px] text-fg-2">{f}</span>
                ))}
              </div>
              {params.length > 0 ? (
                <div className="mt-4">
                  <div className="mb-2 text-[11px] font-semibold tracking-wide text-muted uppercase">{t("forecast.global.params")}</div>
                  <dl className="grid grid-cols-2 gap-x-4 gap-y-1.5 rounded-lg border border-border bg-surface-2 p-3 text-xs sm:grid-cols-3">
                    {params.map(([k, v]) => (
                      <div key={k} className="min-w-0">
                        <dt className="truncate font-mono text-[11px] text-muted">{k}</dt>
                        <dd className="tnum truncate font-semibold text-fg">{typeof v === "object" ? JSON.stringify(v) : String(v)}</dd>
                      </div>
                    ))}
                  </dl>
                </div>
              ) : null}
            </div>
          ) : null}
          <div>
            {perf.artifacts.length > 0 ? (
              <>
                <div className="mb-2 text-[11px] font-semibold tracking-wide text-muted uppercase">{t("forecast.global.artifacts")}</div>
                <ul className="divide-y divide-border rounded-lg border border-border">
                  {perf.artifacts.map((a) => (
                    <li key={a.name} className="px-3 py-2 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate font-semibold text-fg">{a.name}</span>
                        <Badge tone="neutral">{a.algorithm}</Badge>
                      </div>
                      <div className="mt-0.5 flex flex-wrap gap-x-3 text-[11px] text-muted">
                        <span>{fmtDateTime(a.trained_at, locale)}</span>
                        <span>{fmtInt(a.rows, locale)} rows</span>
                        <span className="truncate font-mono">{a.path}</span>
                      </div>
                    </li>
                  ))}
                </ul>
              </>
            ) : null}
            {perf.notes.length > 0 ? (
              <div className="mt-4">
                <Collapsible title={t("forecast.global.notes")}>
                  <ul className="space-y-1.5">
                    {perf.notes.map((n, i) => (
                      <li key={i}>• {n}</li>
                    ))}
                  </ul>
                </Collapsible>
              </div>
            ) : null}
          </div>
        </div>
      </div>
    </Card>
  );
}

function PerfFact({ icon, label, value, sub }: { icon: React.ReactNode; label: string; value: string; sub?: string }) {
  return (
    <div className="bg-surface px-5 py-4">
      <div className="flex items-center gap-1.5 text-[11px] font-medium tracking-wide text-muted uppercase">
        {icon} {label}
      </div>
      <div className="tnum mt-1.5 text-[15px] font-semibold text-fg">{value}</div>
      {sub ? <div className="tnum mt-0.5 text-[11.5px] text-muted">{sub}</div> : null}
    </div>
  );
}
