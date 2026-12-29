"use client";

import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import {
  AlertTriangle, Check, ChevronDown, Download, FileText, FolderOpen, Layers, Loader2, Search, SlidersHorizontal,
  Sparkles, Trash2, Wand2, X,
} from "lucide-react";
import { AuthGate } from "@/components/guards";
import { useI18n } from "@/components/providers";
import { ReportView } from "@/components/reports/ReportView";
import {
  Alert, Badge, Button, Card, CardHeader, ConfirmDialog, EmptyState, ErrorState, Field, Input, Select, Textarea,
} from "@/components/ui";
import { api, describeError, saveBlob } from "@/lib/api";
import { useApi } from "@/lib/hooks";
import { CURRENCIES, fmtDate, fmtDateTime, pickName } from "@/lib/format";
import { cn, normalizeWeights } from "@/lib/utils";
import type {
  AuthMode, Channel, Currency, ForecastModel, Language, MarketWeights, ReportRequest, ReportResponse, ReportSummary, SupplierWeights, Tone,
} from "@/lib/types";

type TFunc = ReturnType<typeof useI18n>["t"];

const DEFAULT_MARKET_WEIGHTS: MarketWeights = { market_size: 25, growth: 25, momentum: 15, economic_strength: 15, openness: 10, stability: 10 };
const DEFAULT_SUPPLIER_WEIGHTS: SupplierWeights = { price: 30, delivery: 20, reliability: 30, quality: 20 };
const MARKET_KEYS: (keyof MarketWeights)[] = ["market_size", "growth", "momentum", "economic_strength", "openness", "stability"];
const SUPPLIER_KEYS: (keyof SupplierWeights)[] = ["price", "delivery", "reliability", "quality"];
const LANGUAGES: Language[] = ["en", "zh", "es", "fr", "de", "ar"];
const CHANNELS: Channel[] = ["marketplace", "social", "search", "email"];
const TONES: Tone[] = ["professional", "friendly", "premium"];

interface PricingState {
  unitCost: string;
  sellingPrice: string;
  currency: Currency;
  freight: string;
  duty: string;
  platformFee: string;
  paymentFee: string;
  marketing: string;
  other: string;
  units: string;
}

const DEFAULT_PRICING: PricingState = {
  unitCost: "35", sellingPrice: "19.9", currency: "USD", freight: "2.5", duty: "0", platformFee: "8", paymentFee: "2.5", marketing: "1", other: "0.5", units: "100",
};

const MARKET_LABEL: Record<keyof MarketWeights, "markets.comp.market_size" | "markets.comp.growth" | "markets.comp.momentum" | "markets.comp.economic_strength" | "markets.comp.openness" | "markets.comp.stability"> = {
  market_size: "markets.comp.market_size",
  growth: "markets.comp.growth",
  momentum: "markets.comp.momentum",
  economic_strength: "markets.comp.economic_strength",
  openness: "markets.comp.openness",
  stability: "markets.comp.stability",
};

const SUPPLIER_LABEL: Record<keyof SupplierWeights, "sup.weights.price" | "sup.weights.delivery" | "sup.weights.reliability" | "sup.weights.quality"> = {
  price: "sup.weights.price",
  delivery: "sup.weights.delivery",
  reliability: "sup.weights.reliability",
  quality: "sup.weights.quality",
};

function n(v: string, fallback = 0): number {
  const t = v.trim();
  if (t === "") return fallback;
  const x = Number(t);
  return Number.isFinite(x) ? x : NaN;
}

export default function ReportsPage() {
  return (
    <AuthGate>
      <Suspense fallback={<ReportsSkeleton />}>
        <ReportsInner />
      </Suspense>
    </AuthGate>
  );
}

function ReportsSkeleton() {
  return (
    <div className="space-y-5" role="status" aria-live="polite">
      <div className="skeleton h-8 w-56" />
      <Card className="space-y-3 p-5">
        <div className="skeleton h-4 w-40" />
        <div className="skeleton h-24 w-full" />
      </Card>
      <span className="sr-only">Loading…</span>
    </div>
  );
}

function ReportsInner() {
  const { t, locale } = useI18n();
  const searchParams = useSearchParams();

  const products = useApi((signal) => api.products.list({ limit: 100 }, signal), []);
  const countries = useApi((signal) => api.countries.list(undefined, signal), []);
  const forecastOptions = useApi((signal) => api.forecast.options(signal), []);
  const saved = useApi((signal) => api.reports.list(signal), []);

  /* ------------------------------ Builder state ------------------------------ */
  const [productId, setProductId] = useState<number | null>(null);
  const [countryCodes, setCountryCodes] = useState<string[]>([]);
  const [targetMarket, setTargetMarket] = useState("");
  const [marketWeights, setMarketWeights] = useState<MarketWeights>(DEFAULT_MARKET_WEIGHTS);
  const [supplierWeights, setSupplierWeights] = useState<SupplierWeights>(DEFAULT_SUPPLIER_WEIGHTS);
  const [pricingEnabled, setPricingEnabled] = useState(false);
  const [pricing, setPricing] = useState<PricingState>(DEFAULT_PRICING);
  const [mktLanguage, setMktLanguage] = useState<Language>("en");
  const [mktChannel, setMktChannel] = useState<Channel>("marketplace");
  const [mktTone, setMktTone] = useState<Tone>("professional");
  const [researchQuestion, setResearchQuestion] = useState("");
  const [includeDemo, setIncludeDemo] = useState(true);
  const [aiMode, setAiMode] = useState<"auto" | "true" | "false">("auto");
  const [forecastModel, setForecastModel] = useState<ForecastModel>("best");
  const [horizon, setHorizon] = useState(3);
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  /* ------------------------------ Report state ------------------------------ */
  const [report, setReport] = useState<ReportResponse | null>(null);
  const [reportLoading, setReportLoading] = useState(false);
  const [reportError, setReportError] = useState<unknown>(null);
  const [loadingId, setLoadingId] = useState<number | null>(null);
  const [generating, setGenerating] = useState(false);
  const [genError, setGenError] = useState<unknown>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [pdfId, setPdfId] = useState<number | null>(null);
  const [pdfError, setPdfError] = useState<unknown>(null);
  const [deleting, setDeleting] = useState<ReportSummary | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);

  const abortGenRef = useRef<AbortController | null>(null);
  const abortOpenRef = useRef<AbortController | null>(null);
  const reportRef = useRef<ReportResponse | null>(null);
  const productSeeded = useRef(false);

  useEffect(() => {
    reportRef.current = report;
  }, [report]);

  useEffect(() => () => { abortGenRef.current?.abort(); abortOpenRef.current?.abort(); }, []);

  /* Seed product from query or first item */
  useEffect(() => {
    if (!products.data) return;
    const items = products.data.items;
    if (items.length === 0) return;
    if (!productSeeded.current) {
      productSeeded.current = true;
      const qp = searchParams.get("product");
      const fromQuery = qp && items.some((p) => p.id === Number(qp)) ? Number(qp) : null;
      setProductId(fromQuery ?? items[0].id);
    }
  }, [products.data, searchParams]);

  const openReport = useCallback(async (id: number) => {
    abortOpenRef.current?.abort();
    const ctrl = new AbortController();
    abortOpenRef.current = ctrl;
    setLoadingId(id);
    setReportLoading(true);
    setReportError(null);
    setPdfError(null);
    try {
      const res = await api.reports.get(id, ctrl.signal);
      if (ctrl.signal.aborted) return;
      setReport(res);
    } catch (err) {
      if (err && typeof err === "object" && (err as { name?: string }).name === "AbortError") return;
      setReportError(err);
    } finally {
      if (!ctrl.signal.aborted) {
        setReportLoading(false);
        setLoadingId(null);
      }
    }
  }, []);

  /* Deep link ?open= */
  useEffect(() => {
    const raw = searchParams.get("open");
    if (!raw) return;
    const id = Number(raw);
    if (!Number.isInteger(id) || id <= 0) return;
    if (reportRef.current?.id === id && !reportError) return;
    if (loadingId === id) return;
    openReport(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams]);

  const showReport = useCallback((res: ReportResponse) => {
    setReport(res);
    setReportError(null);
    if (res.id != null && typeof window !== "undefined") {
      window.history.replaceState(null, "", `/reports?open=${res.id}`);
    }
  }, []);

  const generate = async () => {
    if (!productId) return;
    setFormError(null);
    setGenError(null);
    setNotice(null);
    setPdfError(null);

    let pricingBody: ReportRequest["pricing"];
    if (pricingEnabled) {
      const unitCost = n(pricing.unitCost, NaN);
      const sellingPrice = n(pricing.sellingPrice, NaN);
      const freight = n(pricing.freight);
      const duty = n(pricing.duty);
      const platformFee = n(pricing.platformFee);
      const paymentFee = n(pricing.paymentFee);
      const marketing = n(pricing.marketing);
      const other = n(pricing.other);
      const units = n(pricing.units);
      if (!Number.isFinite(unitCost) || unitCost <= 0) {
        setFormError(t("profit.invalidCost"));
        return;
      }
      if (!Number.isFinite(sellingPrice) || sellingPrice <= 0) {
        setFormError(t("profit.invalidPrice"));
        return;
      }
      if ([freight, duty, platformFee, paymentFee, marketing, other, units].some((x) => !Number.isFinite(x) || x < 0)) {
        setFormError(t("profit.invalidNumber"));
        return;
      }
      pricingBody = {
        unit_cost: unitCost,
        selling_price: sellingPrice,
        currency: pricing.currency,
        freight_per_unit: freight,
        duty_rate_pct: duty,
        platform_fee_pct: platformFee,
        payment_fee_pct: paymentFee,
        marketing_per_unit: marketing,
        other_per_unit: other,
        units_per_month: units,
      };
    }

    const mw = normalizeWeights(marketWeights);
    const sw = normalizeWeights(supplierWeights);
    const useLlm: AuthMode = aiMode === "auto" ? "auto" : aiMode === "true";

    const body: ReportRequest = {
      product_id: productId,
      country_codes: countryCodes.length > 0 ? countryCodes : undefined,
      target_market: targetMarket || undefined,
      market_weights: {
        market_size: mw.market_size, growth: mw.growth, momentum: mw.momentum, economic_strength: mw.economic_strength, openness: mw.openness, stability: mw.stability,
      },
      supplier_weights: { price: sw.price, delivery: sw.delivery, reliability: sw.reliability, quality: sw.quality },
      pricing: pricingBody,
      marketing: { language: mktLanguage, channel: mktChannel, tone: mktTone },
      research_question: researchQuestion.trim() || undefined,
      include_demo_data: includeDemo,
      use_llm: useLlm,
      forecast_model: forecastModel,
      forecast_horizon: horizon,
    };

    abortGenRef.current?.abort();
    const ctrl = new AbortController();
    abortGenRef.current = ctrl;
    setGenerating(true);
    try {
      const res = await api.agents.report(body, ctrl.signal);
      if (ctrl.signal.aborted) return;
      showReport(res);
      setNotice(res.id != null ? t("report.generated") : t("report.generatedGuest"));
      saved.reload();
    } catch (err) {
      if (err && typeof err === "object" && (err as { name?: string }).name === "AbortError") return;
      setGenError(err);
    } finally {
      if (abortGenRef.current === ctrl) setGenerating(false);
    }
  };

  const downloadPdf = async (id: number) => {
    setPdfId(id);
    setPdfError(null);
    try {
      const { blob, filename } = await api.reports.pdf(id);
      saveBlob(blob, filename);
    } catch (err) {
      setPdfError(err);
    } finally {
      setPdfId(null);
    }
  };

  const confirmDelete = async () => {
    if (!deleting) return;
    setDeleteBusy(true);
    try {
      await api.reports.remove(deleting.id);
      const wasOpen = report?.id === deleting.id;
      setDeleting(null);
      setNotice(t("report.deleted"));
      saved.reload();
      if (wasOpen) {
        setReport(null);
        window.history.replaceState(null, "", "/reports");
      }
    } catch (err) {
      setDeleting(null);
      setGenError(err);
    } finally {
      setDeleteBusy(false);
    }
  };

  const list = saved.data ?? [];
  const reportProductName = report ? pickName(locale, report.product.name_en, report.product.name_zh) : "";
  const forecastModels = forecastOptions.data?.models ?? [{ key: "best" as ForecastModel, label: t("report.modelBest"), description: "" }];

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-fg sm:text-[28px] sm:leading-9">{t("report.title")}</h1>
        <p className="mt-1.5 max-w-3xl text-sm leading-6 text-muted">{t("report.subtitle")}</p>
      </div>

      {/* Saved reports */}
      <Card className="p-5">
        <CardHeader
          title={t("report.savedTitle")}
          subtitle={saved.data ? `${list.length}` : undefined}
          icon={<FolderOpen className="h-4.5 w-4.5" />}
          action={
            <Button variant="ghost" size="sm" onClick={saved.reload} loading={saved.loading && Boolean(saved.data)}>
              {t("common.retry")}
            </Button>
          }
        />
        <div className="mt-3">
          {saved.loading && !saved.data ? (
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {Array.from({ length: 3 }).map((_, i) => <div key={i} className="skeleton h-20 w-full rounded-xl" />)}
            </div>
          ) : saved.error ? (
            <ErrorState error={saved.error} onRetry={saved.reload} compact />
          ) : list.length === 0 ? (
            <EmptyState icon={<FileText className="h-5 w-5" />} title={t("report.savedEmpty")} className="py-7" />
          ) : (
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {list.map((s) => {
                const active = report?.id === s.id || loadingId === s.id;
                return (
                  <div
                    key={s.id}
                    className={cn(
                      "flex flex-col justify-between gap-2.5 rounded-xl border p-3.5 transition-colors",
                      active ? "border-primary/50 bg-primary-soft/40" : "border-border bg-surface-2 hover:border-border-strong",
                    )}
                  >
                    <div className="min-w-0">
                      <div className="flex items-start justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => openReport(s.id)}
                          className="cursor-pointer truncate text-left text-[13.5px] font-semibold text-fg hover:text-primary"
                          title={s.title}
                        >
                          {s.title}
                        </button>
                        {active ? <Badge tone="blue">{t("report.current")}</Badge> : null}
                      </div>
                      <div className="mt-1 truncate text-[11.5px] text-muted">
                        {s.product_name}
                        {s.market_name ? ` → ${s.market_name}` : ""}
                      </div>
                      <div className="mt-0.5 text-[11px] text-muted">{fmtDate(s.created_at, locale)} · #{s.id}</div>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <Button size="sm" variant="secondary" onClick={() => openReport(s.id)} loading={loadingId === s.id}>
                        {loadingId !== s.id ? <FolderOpen className="h-3.5 w-3.5" /> : null}
                        {t("report.open")}
                      </Button>
                      <Button size="sm" variant="ghost" onClick={() => downloadPdf(s.id)} loading={pdfId === s.id}>
                        {pdfId !== s.id ? <Download className="h-3.5 w-3.5" /> : null}
                        PDF
                      </Button>
                      <Button
                        size="icon"
                        variant="dangerGhost"
                        aria-label={t("report.delete")}
                        title={t("report.delete")}
                        onClick={() => setDeleting(s)}
                        className="ml-auto"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </Card>

      {notice ? (
        <Alert tone="success" className="items-center" action={<button type="button" onClick={() => setNotice(null)} className="cursor-pointer text-xs font-semibold underline underline-offset-2">{t("common.close")}</button>}>
          {notice}
        </Alert>
      ) : null}
      {pdfError ? <Alert tone="danger">{describeError(pdfError)}</Alert> : null}

      <div className="grid gap-5 xl:grid-cols-[minmax(0,390px)_minmax(0,1fr)] xl:items-start">
        {/* ------------------------------ Builder ------------------------------ */}
        <Card className="p-5">
          <CardHeader title={t("report.builderTitle")} subtitle={t("report.builderHint")} icon={<Sparkles className="h-4.5 w-4.5" />} />

          {products.loading && !products.data ? (
            <div className="mt-4 space-y-3">
              <div className="skeleton h-9 w-full" />
              <div className="skeleton h-24 w-full" />
              <div className="skeleton h-9 w-full" />
            </div>
          ) : products.error ? (
            <div className="mt-4"><ErrorState error={products.error} onRetry={products.reload} compact /></div>
          ) : !products.data || products.data.items.length === 0 ? (
            <EmptyState icon={<Layers className="h-5 w-5" />} title={t("common.empty")} />
          ) : (
            <form
              className="mt-4 space-y-4"
              noValidate
              onSubmit={(e) => {
                e.preventDefault();
                generate();
              }}
            >
              <Field label={t("report.product")} htmlFor="rp-product" required>
                <Select id="rp-product" value={productId ?? ""} onChange={(e) => setProductId(Number(e.target.value) || null)}>
                  {products.data.items.map((p) => (
                    <option key={p.id} value={p.id}>HS {p.hs_code} · {pickName(locale, p.name_en, p.name_zh)}</option>
                  ))}
                </Select>
              </Field>

              <div>
                <div className="mb-1.5 flex items-baseline justify-between gap-2">
                  <label className="text-[13px] leading-5 font-medium text-fg-2">{t("report.countries")}</label>
                  {countryCodes.length > 0 ? (
                    <button type="button" onClick={() => setCountryCodes([])} className="cursor-pointer text-xs font-semibold text-primary underline-offset-2 hover:underline">
                      {t("report.countriesClear")} ({countryCodes.length})
                    </button>
                  ) : null}
                </div>
                {countries.loading && !countries.data ? (
                  <div className="skeleton h-28 w-full rounded-lg" />
                ) : countries.error ? (
                  <ErrorState error={countries.error} onRetry={countries.reload} compact />
                ) : (
                  <CountryMultiSelect
                    countries={countries.data ?? []}
                    selected={countryCodes}
                    onChange={setCountryCodes}
                    locale={locale}
                    t={t}
                  />
                )}
                <p className="mt-1.5 text-xs leading-5 text-muted">{t("report.countriesHint")}</p>
              </div>

              <Field label={t("report.targetMarket")} htmlFor="rp-target" hint={t("report.targetMarketHint")}>
                <Select id="rp-target" value={targetMarket} onChange={(e) => setTargetMarket(e.target.value)}>
                  <option value="">{t("report.targetMarketAuto")}</option>
                  {(countries.data ?? []).map((c) => (
                    <option key={c.code} value={c.code}>{pickName(locale, c.name_en, c.name_zh)} ({c.code})</option>
                  ))}
                </Select>
              </Field>

              <div className="grid gap-4 sm:grid-cols-2">
                <Field label={t("report.forecastModel")} htmlFor="rp-model">
                  <Select id="rp-model" value={forecastModel} onChange={(e) => setForecastModel(e.target.value as ForecastModel)}>
                    {forecastOptions.loading && !forecastOptions.data ? <option value="best">{t("common.loading")}</option> : null}
                    {forecastModels.map((m) => (
                      <option key={m.key} value={m.key}>{m.key === "best" ? t("report.modelBest") : m.label}</option>
                    ))}
                  </Select>
                </Field>
                <Field label={t("report.forecastHorizon")} htmlFor="rp-horizon">
                  <Select id="rp-horizon" value={horizon} onChange={(e) => setHorizon(Number(e.target.value))}>
                    {[1, 2, 3, 4, 5].map((h) => (
                      <option key={h} value={h}>{t("forecast.horizonYears", { n: h })}</option>
                    ))}
                  </Select>
                </Field>
              </div>

              <Field label={t("report.researchQuestion")} htmlFor="rp-question" hint={t("common.optional")}>
                <Textarea
                  id="rp-question"
                  rows={2}
                  value={researchQuestion}
                  onChange={(e) => setResearchQuestion(e.target.value)}
                  placeholder={t("report.researchQuestionPlaceholder")}
                  maxLength={500}
                />
              </Field>

              <div className="flex flex-col gap-3 rounded-lg border border-border bg-surface-2 px-3.5 py-3">
                <label className="inline-flex cursor-pointer items-start gap-2.5 text-[13px]">
                  <input type="checkbox" checked={includeDemo} onChange={(e) => setIncludeDemo(e.target.checked)} className="mt-0.5 h-4 w-4 cursor-pointer accent-[var(--primary)]" />
                  <span>
                    <span className="font-medium text-fg-2">{t("report.includeDemo")}</span>
                    <span className="block text-[11.5px] leading-5 text-muted">{t("report.includeDemoHint")}</span>
                  </span>
                </label>
                <Field label={t("asst.aiMode")} htmlFor="rp-ai">
                  <Select id="rp-ai" value={aiMode} onChange={(e) => setAiMode(e.target.value as "auto" | "true" | "false")}>
                    <option value="auto">{t("mkt.aiAuto")}</option>
                    <option value="true">{t("mkt.aiOn")}</option>
                    <option value="false">{t("mkt.aiOff")}</option>
                  </Select>
                </Field>
              </div>

              {/* Advanced */}
              <div className="rounded-lg border border-border">
                <button
                  type="button"
                  onClick={() => setAdvancedOpen((v) => !v)}
                  aria-expanded={advancedOpen}
                  className="flex w-full cursor-pointer items-center justify-between gap-2 px-3.5 py-3 text-left text-[13px] font-semibold text-fg-2 hover:text-fg"
                >
                  <span className="inline-flex items-center gap-2"><SlidersHorizontal className="h-3.5 w-3.5 text-muted" /> {t("report.advanced")}</span>
                  <ChevronDown className={cn("h-4 w-4 text-muted transition-transform", advancedOpen && "rotate-180")} />
                </button>
                {advancedOpen ? (
                  <div className="space-y-5 border-t border-border p-3.5">
                    {/* Market weights */}
                    <div>
                      <div className="mb-1.5 flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-fg-2">{t("report.marketWeights")}</span>
                        <button type="button" onClick={() => setMarketWeights(DEFAULT_MARKET_WEIGHTS)} className="cursor-pointer text-[11.5px] font-semibold text-primary hover:underline">
                          {t("report.resetWeights")}
                        </button>
                      </div>
                      <WeightGrid
                        idPrefix="rp-mw"
                        keys={MARKET_KEYS}
                        weights={marketWeights}
                        onChange={(k, v) => setMarketWeights((prev) => ({ ...prev, [k]: v }))}
                        max={50}
                        labelFor={(k) => t(MARKET_LABEL[k])}
                      />
                    </div>

                    {/* Supplier weights */}
                    <div>
                      <div className="mb-1.5 flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-fg-2">{t("report.supplierWeights")}</span>
                        <button type="button" onClick={() => setSupplierWeights(DEFAULT_SUPPLIER_WEIGHTS)} className="cursor-pointer text-[11.5px] font-semibold text-primary hover:underline">
                          {t("report.resetWeights")}
                        </button>
                      </div>
                      <WeightGrid
                        idPrefix="rp-sw"
                        keys={SUPPLIER_KEYS}
                        weights={supplierWeights}
                        onChange={(k, v) => setSupplierWeights((prev) => ({ ...prev, [k]: v }))}
                        max={60}
                        labelFor={(k) => t(SUPPLIER_LABEL[k])}
                      />
                    </div>
                    <p className="-mt-3 text-[11px] leading-5 text-muted">{t("report.weightsHint")}</p>

                    {/* Pricing */}
                    <div className="rounded-lg border border-border bg-surface-2 p-3.5">
                      <label className="inline-flex cursor-pointer items-start gap-2.5 text-[13px]">
                        <input type="checkbox" checked={pricingEnabled} onChange={(e) => setPricingEnabled(e.target.checked)} className="mt-0.5 h-4 w-4 cursor-pointer accent-[var(--primary)]" />
                        <span>
                          <span className="font-medium text-fg-2">{t("report.pricingEnable")}</span>
                          <span className="block text-[11.5px] leading-5 text-muted">{t("report.pricingHint")}</span>
                        </span>
                      </label>
                      {pricingEnabled ? (
                        <div className="mt-4 grid gap-3 sm:grid-cols-2">
                          <PricingNum id="rp-uc" label={`${t("profit.unitCost")} (CNY)`} value={pricing.unitCost} onChange={(v) => setPricing((p) => ({ ...p, unitCost: v }))} />
                          <Field label={t("profit.currency")} htmlFor="rp-cur">
                            <Select id="rp-cur" value={pricing.currency} onChange={(e) => setPricing((p) => ({ ...p, currency: e.target.value as Currency }))}>
                              {CURRENCIES.map((c) => <option key={c} value={c}>{c}</option>)}
                            </Select>
                          </Field>
                          <PricingNum id="rp-sp" label={`${t("profit.sellingPrice")} (${pricing.currency})`} value={pricing.sellingPrice} onChange={(v) => setPricing((p) => ({ ...p, sellingPrice: v }))} />
                          <PricingNum id="rp-fr" label={`${t("profit.freight")} (${pricing.currency})`} value={pricing.freight} onChange={(v) => setPricing((p) => ({ ...p, freight: v }))} />
                          <PricingNum id="rp-du" label={t("profit.duty")} value={pricing.duty} onChange={(v) => setPricing((p) => ({ ...p, duty: v }))} />
                          <PricingNum id="rp-pf" label={t("profit.platformFee")} value={pricing.platformFee} onChange={(v) => setPricing((p) => ({ ...p, platformFee: v }))} />
                          <PricingNum id="rp-pay" label={t("profit.paymentFee")} value={pricing.paymentFee} onChange={(v) => setPricing((p) => ({ ...p, paymentFee: v }))} />
                          <PricingNum id="rp-mk" label={`${t("profit.marketing")} (${pricing.currency})`} value={pricing.marketing} onChange={(v) => setPricing((p) => ({ ...p, marketing: v }))} />
                          <PricingNum id="rp-ot" label={`${t("profit.other")} (${pricing.currency})`} value={pricing.other} onChange={(v) => setPricing((p) => ({ ...p, other: v }))} />
                          <PricingNum id="rp-un" label={t("profit.unitsPerMonth")} value={pricing.units} onChange={(v) => setPricing((p) => ({ ...p, units: v }))} />
                        </div>
                      ) : null}
                    </div>

                    {/* Marketing options */}
                    <div>
                      <div className="mb-1.5 text-xs font-semibold text-fg-2">{t("report.marketingTitle")}</div>
                      <div className="grid gap-3 sm:grid-cols-3">
                        <Field label={t("report.marketingLanguage")} htmlFor="rp-ml">
                          <Select id="rp-ml" value={mktLanguage} onChange={(e) => setMktLanguage(e.target.value as Language)}>
                            {LANGUAGES.map((l) => <option key={l} value={l}>{t(`mkt.language.${l}` as "mkt.language.en")}</option>)}
                          </Select>
                        </Field>
                        <Field label={t("report.marketingChannel")} htmlFor="rp-mc">
                          <Select id="rp-mc" value={mktChannel} onChange={(e) => setMktChannel(e.target.value as Channel)}>
                            {CHANNELS.map((c) => <option key={c} value={c}>{t(`mkt.channel.${c}` as "mkt.channel.marketplace")}</option>)}
                          </Select>
                        </Field>
                        <Field label={t("report.marketingTone")} htmlFor="rp-mt">
                          <Select id="rp-mt" value={mktTone} onChange={(e) => setMktTone(e.target.value as Tone)}>
                            {TONES.map((tn) => <option key={tn} value={tn}>{t(`mkt.tone.${tn}` as "mkt.tone.professional")}</option>)}
                          </Select>
                        </Field>
                      </div>
                      <p className="mt-1.5 text-[11px] leading-5 text-muted">{t("report.marketingHint")}</p>
                    </div>
                  </div>
                ) : null}
              </div>

              {formError ? <Alert tone="danger">{formError}</Alert> : null}
              {genError ? <ErrorState error={genError} onRetry={generate} title={t("common.errorTitle")} compact /> : null}

              <Button type="submit" size="lg" loading={generating} disabled={!productId} className="w-full">
                {!generating ? <Wand2 className="h-4 w-4" /> : null}
                {generating ? t("report.generating") : t("report.generate")}
              </Button>
              <p className="flex items-start gap-1.5 text-[11.5px] leading-5 text-muted">
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" /> {t("report.generatingHint")}
              </p>
            </form>
          )}
        </Card>

        {/* ------------------------------ Report view ------------------------------ */}
        <div id="report-view" className="min-w-0 space-y-4">
          {reportLoading && loadingId != null && (!report || report.id !== loadingId) ? (
            <Card className="space-y-4 p-5" role="status" aria-live="polite">
              <div className="flex items-center gap-2 text-[13px] text-muted"><Loader2 className="h-4 w-4 animate-spin" /> {t("common.loading")} (#{loadingId})</div>
              <div className="skeleton h-8 w-2/3" />
              <div className="skeleton h-28 w-full" />
              <div className="skeleton h-64 w-full" />
              <div className="skeleton h-40 w-full" />
            </Card>
          ) : null}

          {generating && !reportLoading ? (
            <Card className="space-y-4 p-5" role="status" aria-live="polite">
              <div className="flex items-center gap-2.5 text-[13.5px] font-semibold text-fg">
                <Loader2 className="h-4 w-4 animate-spin text-primary" /> {t("report.generating")}
              </div>
              <p className="text-xs leading-5 text-muted">{t("report.generatingHint")}</p>
              <div className="skeleton h-8 w-2/3" />
              <div className="skeleton h-28 w-full" />
              <div className="skeleton h-56 w-full" />
            </Card>
          ) : null}

          {reportError ? (
            <ErrorState
              error={reportError}
              onRetry={loadingId != null ? () => openReport(loadingId) : undefined}
              title={t("common.errorTitle")}
              compact
            />
          ) : null}

          {!report && !reportLoading && !generating && !reportError ? (
            <Card>
              <EmptyState icon={<FileText className="h-5 w-5" />} title={t("report.emptyTitle")} description={t("report.emptyDesc")} />
            </Card>
          ) : null}

          {report && !reportLoading ? (
            <div className={cn("space-y-4 transition-opacity", generating && "pointer-events-none opacity-50")} aria-busy={generating}>
              <Card className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0">
                  <div className="text-[11px] font-semibold tracking-wide text-muted uppercase">{t("report.current")}</div>
                  <div className="mt-0.5 truncate text-[14px] font-semibold text-fg">{report.title}</div>
                  <div className="mt-0.5 text-[11.5px] text-muted">
                    {reportProductName} · {fmtDateTime(report.generated_at, locale)}
                    {report.id != null ? ` · #${report.id}` : ` · ${t("report.unsavedBadge")}`}
                  </div>
                </div>
                <div className="flex shrink-0 flex-wrap items-center gap-2">
                  {report.id != null ? (
                    <>
                      <Button size="sm" variant="secondary" onClick={() => downloadPdf(report.id!)} loading={pdfId === report.id}>
                        {pdfId !== report.id ? <Download className="h-3.5 w-3.5" /> : null}
                        {pdfId === report.id ? t("report.downloading") : t("report.downloadPdf")}
                      </Button>
                      <Button
                        size="sm"
                        variant="dangerGhost"
                        onClick={() => {
                          const s = list.find((x) => x.id === report.id);
                          if (s) setDeleting(s);
                          else setReport(null);
                        }}
                      >
                        <Trash2 className="h-3.5 w-3.5" /> {t("report.delete")}
                      </Button>
                    </>
                  ) : null}
                </div>
              </Card>
              <ReportView data={report} />
            </div>
          ) : null}
        </div>
      </div>

      <ConfirmDialog
        open={Boolean(deleting)}
        title={t("report.delete")}
        message={deleting ? t("report.deleteConfirm", { name: deleting.title }) : ""}
        confirmLabel={t("common.delete")}
        cancelLabel={t("common.cancel")}
        onConfirm={confirmDelete}
        onCancel={() => setDeleting(null)}
        loading={deleteBusy}
      />
    </div>
  );
}

/* ------------------------------ Helper fields ------------------------------ */

function PricingNum({ id, label, value, onChange }: { id: string; label: string; value: string; onChange: (v: string) => void }) {
  return (
    <Field label={label} htmlFor={id}>
      <Input id={id} type="number" inputMode="decimal" step="any" value={value} onChange={(e) => onChange(e.target.value)} className="tnum" />
    </Field>
  );
}

function WeightGrid<K extends string>({
  idPrefix, keys, weights, onChange, max, labelFor,
}: {
  idPrefix: string;
  keys: K[];
  weights: Record<K, number>;
  onChange: (key: K, value: number) => void;
  max: number;
  labelFor: (key: K) => string;
}) {
  const normalized = useMemo(() => normalizeWeights(weights), [weights]);
  return (
    <div className="grid gap-x-4 gap-y-3 rounded-lg border border-border bg-surface-2 p-3.5 sm:grid-cols-2">
      {keys.map((key) => (
        <div key={key}>
          <div className="mb-1 flex items-baseline justify-between gap-2">
            <label htmlFor={`${idPrefix}-${key}`} className="text-[12px] font-medium text-fg-2">{labelFor(key)}</label>
            <span className="tnum text-[11.5px] font-semibold text-primary">{(normalized[key] * 100).toFixed(0)}%</span>
          </div>
          <input
            id={`${idPrefix}-${key}`}
            type="range"
            min={0}
            max={max}
            step={1}
            value={weights[key]}
            onChange={(e) => onChange(key, Number(e.target.value))}
            className="gp-range"
          />
        </div>
      ))}
    </div>
  );
}

/* ------------------------------ Country multi-select ------------------------------ */

function CountryMultiSelect({
  countries, selected, onChange, locale, t,
}: {
  countries: { code: string; name_en: string; name_zh: string }[];
  selected: string[];
  onChange: (next: string[]) => void;
  locale: "en" | "zh";
  t: TFunc;
}) {
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const boxRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (boxRef.current && !boxRef.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [open]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const base = q
      ? countries.filter((c) => c.code.toLowerCase().includes(q) || c.name_en.toLowerCase().includes(q) || c.name_zh.includes(q))
      : countries;
    const sel = new Set(selected);
    return [...base].sort((a, b) => Number(sel.has(b.code)) - Number(sel.has(a.code)) || a.name_en.localeCompare(b.name_en));
  }, [countries, query, selected]);

  const toggle = (code: string) => {
    onChange(selected.includes(code) ? selected.filter((c) => c !== code) : [...selected, code]);
  };

  const byCode = useMemo(() => new Map(countries.map((c) => [c.code, c])), [countries]);

  return (
    <div ref={boxRef} className="relative">
      {selected.length > 0 ? (
        <div className="mb-2 flex flex-wrap gap-1.5">
          {selected.map((code) => {
            const c = byCode.get(code);
            return (
              <span key={code} className="inline-flex items-center gap-1 rounded-md border border-primary/30 bg-primary-soft py-0.5 pr-1 pl-2 text-[11.5px] font-medium text-primary">
                {c ? pickName(locale, c.name_en, c.name_zh) : code}
                <button
                  type="button"
                  onClick={() => toggle(code)}
                  aria-label={`${t("markets.remove")} ${code}`}
                  className="flex h-4 w-4 cursor-pointer items-center justify-center rounded hover:bg-primary/15"
                >
                  <X className="h-3 w-3" />
                </button>
              </span>
            );
          })}
        </div>
      ) : null}
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="flex h-9 w-full cursor-pointer items-center justify-between gap-2 rounded-lg border border-border bg-surface px-3 text-left text-sm text-fg-2 transition-colors hover:border-border-strong"
      >
        <span className="truncate">
          {selected.length === 0 ? t("markets.allMarkets") : t("report.countriesSelected", { n: selected.length })}
        </span>
        <ChevronDown className={cn("h-4 w-4 shrink-0 text-muted transition-transform", open && "rotate-180")} />
      </button>
      {open ? (
        <div className="absolute z-30 mt-1.5 w-full overflow-hidden rounded-xl border border-border bg-surface shadow-lg">
          <div className="border-b border-border p-2">
            <div className="relative">
              <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-muted" />
              <Input
                autoFocus
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={t("report.countriesSearch")}
                className="h-8 pl-8 text-[13px]"
              />
            </div>
          </div>
          <ul className="max-h-52 overflow-y-auto p-1.5" role="listbox" aria-multiselectable="true">
            {filtered.length === 0 ? (
              <li className="px-2 py-3 text-center text-xs text-muted">{t("common.noResults")}</li>
            ) : (
              filtered.map((c) => {
                const checked = selected.includes(c.code);
                return (
                  <li key={c.code}>
                    <button
                      type="button"
                      role="option"
                      aria-selected={checked}
                      onClick={() => toggle(c.code)}
                      className={cn(
                        "flex w-full cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-left text-[13px] transition-colors",
                        checked ? "bg-primary-soft text-primary" : "text-fg-2 hover:bg-surface-2",
                      )}
                    >
                      <span className={cn("flex h-4 w-4 shrink-0 items-center justify-center rounded border", checked ? "border-primary bg-primary text-white" : "border-border-strong bg-surface")}>
                        {checked ? <Check className="h-3 w-3" /> : null}
                      </span>
                      <span className="min-w-0 flex-1 truncate">{pickName(locale, c.name_en, c.name_zh)}</span>
                      <span className="font-mono text-[10.5px] text-muted">{c.code}</span>
                    </button>
                  </li>
                );
              })
            )}
          </ul>
        </div>
      ) : null}
    </div>
  );
}
