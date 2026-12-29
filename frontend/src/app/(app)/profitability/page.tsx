"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle, BookmarkPlus, Calculator, CheckCircle2, GitCompareArrows, Info, Layers, Plus, RotateCcw, Save, ShieldCheck,
  Trash2, TrendingDown, TrendingUp, X,
} from "lucide-react";
import type { EChartsOption } from "echarts";
import { EChart, escapeHtml, tooltipStyle, useChartTokens } from "@/components/charts/EChart";
import { useAuth, useI18n } from "@/components/providers";
import {
  Alert, Badge, Button, Card, CardHeader, ConfirmDialog, EmptyState, ErrorState, Field, Input, LoadingBlock, Select, StatCard,
  TableWrap, Td, Th, buttonClass,
} from "@/components/ui";
import { api, describeError } from "@/lib/api";
import { useApi } from "@/lib/hooks";
import { CURRENCIES, fmtDateTime, fmtMoney, fmtNumber, fmtPct, pickName } from "@/lib/format";
import { cn } from "@/lib/utils";
import type {
  Currency, ProfitabilityCompareResponse, ProfitabilityInput, ProfitabilityResponse, SavedScenario,
} from "@/lib/types";

type TFunc = ReturnType<typeof useI18n>["t"];

interface FormState {
  productId: string;
  scenarioName: string;
  unitCost: string;
  currency: Currency;
  exchangeRate: string;
  sellingPrice: string;
  freight: string;
  duty: string;
  platformFee: string;
  paymentFee: string;
  marketing: string;
  other: string;
  units: string;
  quantity: string;
}

const DEFAULT_FORM: FormState = {
  productId: "",
  scenarioName: "",
  unitCost: "35",
  currency: "USD",
  exchangeRate: "",
  sellingPrice: "19.9",
  freight: "2.5",
  duty: "0",
  platformFee: "8",
  paymentFee: "2.5",
  marketing: "1",
  other: "0.5",
  units: "100",
  quantity: "100",
};

type NumericField = "unitCost" | "sellingPrice" | "freight" | "duty" | "platformFee" | "paymentFee" | "marketing" | "other" | "units" | "quantity" | "exchangeRate";

const NUMERIC_FIELDS: NumericField[] = ["unitCost", "sellingPrice", "freight", "duty", "platformFee", "paymentFee", "marketing", "other", "units", "quantity", "exchangeRate"];

function parseNum(v: string): number | null {
  if (v.trim() === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : NaN;
}

function validateForm(form: FormState): { ok: boolean; errors: Partial<Record<NumericField, string>> } {
  const errors: Partial<Record<NumericField, string>> = {};
  for (const f of NUMERIC_FIELDS) {
    const v = parseNum(form[f]);
    if (f === "exchangeRate" && form[f].trim() === "") continue;
    if (v == null || Number.isNaN(v)) {
      errors[f] = "invalid";
      continue;
    }
    if (v < 0) errors[f] = "negative";
    if ((f === "unitCost" || f === "sellingPrice") && v <= 0) errors[f] = "positive";
  }
  return { ok: Object.keys(errors).length === 0, errors };
}

function toInput(form: FormState, extra?: Partial<ProfitabilityInput>): ProfitabilityInput {
  const n = (v: string) => {
    const x = parseNum(v);
    return x == null || Number.isNaN(x) ? 0 : x;
  };
  const input: ProfitabilityInput = {
    product_id: form.productId ? Number(form.productId) : undefined,
    scenario_name: form.scenarioName.trim() || undefined,
    unit_cost: n(form.unitCost),
    currency: form.currency,
    selling_price: n(form.sellingPrice),
    freight_per_unit: n(form.freight),
    duty_rate_pct: n(form.duty),
    platform_fee_pct: n(form.platformFee),
    payment_fee_pct: n(form.paymentFee),
    marketing_per_unit: n(form.marketing),
    other_per_unit: n(form.other),
    units_per_month: n(form.units),
    quantity: n(form.quantity),
  };
  if (form.exchangeRate.trim() !== "" && !Number.isNaN(Number(form.exchangeRate))) input.exchange_rate = Number(form.exchangeRate);
  return { ...input, ...extra };
}

function fromInputs(src: Record<string, unknown>): FormState {
  const s = (key: string, fallback: string) => {
    const v = src[key];
    return typeof v === "number" || typeof v === "string" ? String(v) : fallback;
  };
  const cur = typeof src.currency === "string" && (CURRENCIES as readonly string[]).includes(src.currency) ? (src.currency as Currency) : "USD";
  return {
    productId: s("product_id", ""),
    scenarioName: s("scenario_name", s("name", "")),
    unitCost: s("unit_cost", DEFAULT_FORM.unitCost),
    currency: cur,
    exchangeRate: s("exchange_rate", ""),
    sellingPrice: s("selling_price", DEFAULT_FORM.sellingPrice),
    freight: s("freight_per_unit", DEFAULT_FORM.freight),
    duty: s("duty_rate_pct", DEFAULT_FORM.duty),
    platformFee: s("platform_fee_pct", DEFAULT_FORM.platformFee),
    paymentFee: s("payment_fee_pct", DEFAULT_FORM.paymentFee),
    marketing: s("marketing_per_unit", DEFAULT_FORM.marketing),
    other: s("other_per_unit", DEFAULT_FORM.other),
    units: s("units_per_month", DEFAULT_FORM.units),
    quantity: s("quantity", DEFAULT_FORM.quantity),
  };
}

interface DraftScenario {
  id: string;
  name: string;
  inputs: ProfitabilityInput;
}

export default function ProfitabilityPage() {
  const { t, locale } = useI18n();
  const { isAuthenticated, initializing } = useAuth();
  const products = useApi((signal) => api.products.list({ limit: 100 }, signal), []);

  const [form, setForm] = useState<FormState>(DEFAULT_FORM);
  const [errors, setErrors] = useState<Partial<Record<NumericField, string>>>({});
  const [result, setResult] = useState<ProfitabilityResponse | null>(null);
  const [calculating, setCalculating] = useState(false);
  const [calcError, setCalcError] = useState<unknown>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [noticeTone, setNoticeTone] = useState<"success" | "warn">("success");

  const [drafts, setDrafts] = useState<DraftScenario[]>([]);
  const [compare, setCompare] = useState<ProfitabilityCompareResponse | null>(null);
  const [comparing, setComparing] = useState(false);
  const [compareError, setCompareError] = useState<unknown>(null);
  const draftSeq = useRef(0);

  const abortRef = useRef<AbortController | null>(null);
  useEffect(() => () => abortRef.current?.abort(), []);

  const setField = <K extends keyof FormState>(key: K, value: FormState[K]) => {
    setForm((prev) => ({ ...prev, [key]: value }));
    if (key in errors) {
      setErrors((prev) => {
        const next = { ...prev };
        delete next[key as NumericField];
        return next;
      });
    }
  };

  const flash = (msg: string, tone: "success" | "warn" = "success") => {
    setNotice(msg);
    setNoticeTone(tone);
  };

  const calculate = useCallback(
    async (opts?: { save?: boolean; formOverride?: FormState; silent?: boolean }) => {
      const f = opts?.formOverride ?? form;
      const v = validateForm(f);
      setErrors(v.errors);
      if (!v.ok) {
        setCalcError(null);
        return;
      }
      abortRef.current?.abort();
      const ctrl = new AbortController();
      abortRef.current = ctrl;
      setCalculating(true);
      setCalcError(null);
      setNotice(null);
      try {
        const body = toInput(f, opts?.save ? { save: true } : undefined);
        if (opts?.save && !body.scenario_name) body.scenario_name = t("profit.defaultName");
        const res = await api.profitability.calculate(body, ctrl.signal);
        if (ctrl.signal.aborted) return;
        setResult(res);
        if (opts?.save) {
          flash(t("profit.saved"));
          if (!f.scenarioName.trim()) setForm((prev) => ({ ...prev, scenarioName: res.inputs.scenario_name ?? t("profit.defaultName") }));
        } else if (!opts?.silent) {
          flash(t("profit.calculated"), "success");
        }
      } catch (err) {
        if (err && typeof err === "object" && (err as { name?: string }).name === "AbortError") return;
        setCalcError(err);
      } finally {
        if (abortRef.current === ctrl) setCalculating(false);
      }
    },
    [form, t],
  );

  const resetForm = () => {
    setForm(DEFAULT_FORM);
    setErrors({});
    setCalcError(null);
    setResult(null);
    flash(t("profit.defaultsReset"));
  };

  const addDraft = () => {
    const v = validateForm(form);
    setErrors(v.errors);
    if (!v.ok) return;
    const baseName = form.scenarioName.trim() || `${t("profit.defaultName")} ${drafts.length + 1}`;
    const draft: DraftScenario = {
      id: `d${++draftSeq.current}`,
      name: baseName,
      inputs: toInput(form, { scenario_name: undefined, save: undefined }),
    };
    setDrafts((prev) => (prev.length >= 6 ? prev : [...prev, draft]));
    setCompare(null);
    setCompareError(null);
    flash(t("profit.savedDraft", { name: draft.name }));
  };

  const removeDraft = (id: string) => {
    setDrafts((prev) => prev.filter((d) => d.id !== id));
    setCompare(null);
  };

  const runCompare = async () => {
    if (drafts.length < 2) {
      setCompareError(t("profit.compareNeedTwo"));
      return;
    }
    setComparing(true);
    setCompareError(null);
    try {
      const res = await api.profitability.compare({
        scenarios: drafts.map((d) => ({ ...d.inputs, name: d.name })),
      });
      setCompare(res);
    } catch (err) {
      setCompareError(err);
    } finally {
      setComparing(false);
    }
  };

  const loadDraftIntoForm = (d: DraftScenario) => {
    setForm(fromInputs({ ...d.inputs, scenario_name: d.name } as Record<string, unknown>));
    setErrors({});
    setCalcError(null);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const applySaved = (s: SavedScenario) => {
    const flat: Record<string, unknown> = { ...s.inputs, scenario_name: s.name };
    setForm(fromInputs(flat));
    setErrors({});
    setCalcError(null);
    flash(t("profit.savedLoad") + `: ${s.name}`);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-fg sm:text-[28px] sm:leading-9">{t("profit.title")}</h1>
          <p className="mt-1.5 max-w-3xl text-sm leading-6 text-muted">{t("profit.subtitle")}</p>
        </div>
      </div>

      {/* Assumptions + result */}
      <div className="grid gap-5 xl:grid-cols-[minmax(0,430px)_1fr] xl:items-start">
        <Card className="p-5">
          <CardHeader title={t("profit.inputs")} subtitle={t("profit.inputsHint")} icon={<Calculator className="h-4.5 w-4.5" />} />
          <form
            noValidate
            onSubmit={(e) => {
              e.preventDefault();
              calculate();
            }}
            className="mt-4 space-y-4"
          >
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label={t("profit.product")} htmlFor="pf-product" hint={t("common.optional")}>
                <Select id="pf-product" value={form.productId} onChange={(e) => setField("productId", e.target.value)}>
                  <option value="">{t("profit.noProduct")}</option>
                  {(products.data?.items ?? []).map((p) => (
                    <option key={p.id} value={p.id}>HS {p.hs_code} · {pickName(locale, p.name_en, p.name_zh)}</option>
                  ))}
                </Select>
              </Field>
              <Field label={t("profit.scenarioName")} htmlFor="pf-name" hint={t("common.optional")}>
                <Input id="pf-name" value={form.scenarioName} onChange={(e) => setField("scenarioName", e.target.value)} placeholder={t("profit.scenarioPlaceholder")} maxLength={80} />
              </Field>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <NumField id="pf-cost" label={t("profit.unitCost")} value={form.unitCost} onChange={(v) => setField("unitCost", v)} error={errors.unitCost ? t("profit.invalidCost") : undefined} prefix="¥" step="0.01" required />
              <div>
                <Field label={t("profit.currency")} htmlFor="pf-currency" required>
                  <Select id="pf-currency" value={form.currency} onChange={(e) => setField("currency", e.target.value as Currency)}>
                    {CURRENCIES.map((c) => (
                      <option key={c} value={c}>{c}</option>
                    ))}
                  </Select>
                </Field>
              </div>
              <NumField id="pf-price" label={`${t("profit.sellingPrice")} (${form.currency})`} value={form.sellingPrice} onChange={(v) => setField("sellingPrice", v)} error={errors.sellingPrice ? t("profit.invalidPrice") : undefined} step="0.01" required />
              <NumField id="pf-fx" label={t("profit.exchangeRate")} value={form.exchangeRate} onChange={(v) => setField("exchangeRate", v)} placeholder={t("common.auto")} error={errors.exchangeRate ? t("profit.invalidNumber") : undefined} step="0.0001" hint={t("profit.exchangeRateHint")} />
            </div>

            <div className="border-t border-border pt-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <NumField id="pf-freight" label={`${t("profit.freight")} (${form.currency})`} value={form.freight} onChange={(v) => setField("freight", v)} error={errors.freight ? t("profit.invalidNumber") : undefined} step="0.01" />
                <NumField id="pf-duty" label={t("profit.duty")} value={form.duty} onChange={(v) => setField("duty", v)} error={errors.duty ? t("profit.invalidNumber") : undefined} step="0.1" />
                <NumField id="pf-platform" label={t("profit.platformFee")} value={form.platformFee} onChange={(v) => setField("platformFee", v)} error={errors.platformFee ? t("profit.invalidNumber") : undefined} step="0.1" />
                <NumField id="pf-payment" label={t("profit.paymentFee")} value={form.paymentFee} onChange={(v) => setField("paymentFee", v)} error={errors.paymentFee ? t("profit.invalidNumber") : undefined} step="0.1" />
                <NumField id="pf-marketing" label={`${t("profit.marketing")} (${form.currency})`} value={form.marketing} onChange={(v) => setField("marketing", v)} error={errors.marketing ? t("profit.invalidNumber") : undefined} step="0.01" />
                <NumField id="pf-other" label={`${t("profit.other")} (${form.currency})`} value={form.other} onChange={(v) => setField("other", v)} error={errors.other ? t("profit.invalidNumber") : undefined} step="0.01" />
                <NumField id="pf-units" label={t("profit.unitsPerMonth")} value={form.units} onChange={(v) => setField("units", v)} error={errors.units ? t("profit.invalidNumber") : undefined} step="1" />
                <NumField id="pf-qty" label={t("profit.orderQty")} value={form.quantity} onChange={(v) => setField("quantity", v)} error={errors.quantity ? t("profit.invalidNumber") : undefined} step="1" />
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 border-t border-border pt-4">
              <Button type="submit" size="lg" loading={calculating}>
                {!calculating ? <Calculator className="h-4 w-4" /> : null}
                {calculating ? t("profit.calculating") : t("profit.calculate")}
              </Button>
              {isAuthenticated ? (
                <Button type="button" variant="secondary" size="lg" disabled={calculating} onClick={() => calculate({ save: true })}>
                  <Save className="h-4 w-4" /> {t("profit.saveScenario")}
                </Button>
              ) : null}
              <Button type="button" variant="ghost" size="lg" onClick={resetForm} disabled={calculating}>
                <RotateCcw className="h-4 w-4" /> {t("common.reset")}
              </Button>
            </div>
          </form>
        </Card>

        <div className="space-y-5">
          {notice ? <Alert tone={noticeTone} className="items-center">{notice}</Alert> : null}
          {calcError ? <ErrorState error={calcError} onRetry={() => calculate()} title={t("common.errorTitle")} compact /> : null}

          {calculating && !result ? (
            <Card className="space-y-3 p-5" role="status" aria-live="polite">
              <div className="skeleton h-4 w-40" />
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                {Array.from({ length: 4 }).map((_, i) => <div key={i} className="skeleton h-20 w-full rounded-xl" />)}
              </div>
              <div className="skeleton h-64 w-full rounded-lg" />
            </Card>
          ) : null}

          {!result && !calculating && !calcError ? (
            <Card>
              <EmptyState icon={<Calculator className="h-5 w-5" />} title={t("profit.empty")} description={t("profit.inputsHint")} />
            </Card>
          ) : null}

          {result ? (
            <div className={cn("space-y-5 transition-opacity", calculating && "opacity-60")} aria-busy={calculating}>
              <ResultPanel data={result} t={t} locale={locale} />
            </div>
          ) : null}
        </div>
      </div>

      {/* Comparison */}
      <ComparisonPanel
        drafts={drafts}
        compare={compare}
        comparing={comparing}
        error={compareError}
        onAdd={addDraft}
        onRemove={removeDraft}
        onRun={runCompare}
        onClear={() => {
          setDrafts([]);
          setCompare(null);
          setCompareError(null);
        }}
        onLoad={loadDraftIntoForm}
        t={t}
        locale={locale}
      />

      {/* Saved scenarios (auth) */}
      {!initializing && isAuthenticated ? <SavedScenarios onLoad={applySaved} t={t} locale={locale} /> : null}
      {!initializing && !isAuthenticated ? (
        <Card className="flex flex-col items-start justify-between gap-3 p-5 sm:flex-row sm:items-center">
          <div>
            <h3 className="text-[15px] font-semibold text-fg">{t("profit.savedList")}</h3>
            <p className="mt-1 text-[13px] text-muted">{t("dash.workspace.guestDesc")}</p>
          </div>
          <a href="/login?next=%2Fprofitability" className={buttonClass("secondary", "md")}>{t("common.signIn")}</a>
        </Card>
      ) : null}
    </div>
  );
}

/* ------------------------------ Numeric field ------------------------------ */

function NumField({
  id, label, value, onChange, error, hint, prefix, placeholder, step, required,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (v: string) => void;
  error?: string;
  hint?: string;
  prefix?: string;
  placeholder?: string;
  step?: string;
  required?: boolean;
}) {
  return (
    <Field label={label} htmlFor={id} error={error} hint={hint} required={required}>
      <div className="relative">
        {prefix ? <span className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-[13px] font-medium text-muted">{prefix}</span> : null}
        <Input
          id={id}
          type="number"
          inputMode="decimal"
          step={step ?? "any"}
          value={value}
          placeholder={placeholder}
          onChange={(e) => onChange(e.target.value)}
          aria-invalid={Boolean(error)}
          className={cn("tnum", prefix && "pl-7", error && "border-danger focus:border-danger focus:ring-danger/20")}
        />
      </div>
    </Field>
  );
}

/* ------------------------------ Result ------------------------------ */

function ResultPanel({ data, t, locale }: { data: ProfitabilityResponse; t: TFunc; locale: "en" | "zh" }) {
  const { per_unit: u, inputs: inp, currency, monthly, order } = data;
  const positive = u.profit >= 0;
  const cur = (v: number | null | undefined, digits = 2) => (v == null ? "—" : fmtMoney(v, currency, locale, digits));

  return (
    <>
      {data.warnings.length > 0 ? (
        <Alert tone="warn">
          <div className="space-y-1">
            {data.warnings.map((w, i) => (
              <div key={i} className="flex gap-2">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{w}</span>
              </div>
            ))}
          </div>
        </Alert>
      ) : null}

      {/* KPI cards */}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label={t("profit.kpi.profit")}
          value={cur(u.profit)}
          hint={`${currency} · ${inp.scenario_name ?? t("profit.defaultName")}`}
          icon={positive ? <TrendingUp className="h-4.5 w-4.5" /> : <TrendingDown className="h-4.5 w-4.5" />}
          tone={positive ? "green" : "red"}
        />
        <StatCard
          label={t("profit.kpi.margin")}
          value={`${fmtNumber(u.profit_margin_pct, 1)}%`}
          hint={`${t("profit.kpi.totalCost")}: ${cur(u.total_cost)}`}
          icon={<Calculator className="h-4.5 w-4.5" />}
          tone={u.profit_margin_pct >= 20 ? "teal" : u.profit_margin_pct >= 0 ? "amber" : "red"}
        />
        <StatCard
          label={t("profit.kpi.roi")}
          value={u.roi_pct != null ? `${fmtNumber(u.roi_pct, 1)}%` : "—"}
          hint={`${t("profit.kpi.landed")}: ${cur(u.landed_cost)}`}
          icon={<Layers className="h-4.5 w-4.5" />}
          tone="blue"
        />
        <StatCard
          label={t("profit.kpi.breakeven")}
          value={cur(u.break_even_price)}
          hint={`${t("profit.sellingPrice")}: ${cur(u.selling_price)}`}
          icon={<ShieldCheck className="h-4.5 w-4.5" />}
          tone="violet"
        />
      </div>

      <div className="grid gap-5 xl:grid-cols-[1.2fr_1fr]">
        <Card className="overflow-hidden">
          <div className="p-5 pb-3">
            <CardHeader title={t("profit.breakdown")} subtitle={cur(u.selling_price)} icon={<Layers className="h-4.5 w-4.5" />} />
          </div>
          <TableWrap>
            <thead>
              <tr>
                <Th>{t("profit.item")}</Th>
                <Th align="right">{t("profit.amount")}</Th>
                <Th align="right">{t("profit.sharePrice")}</Th>
                <Th align="right">{t("profit.shareCost")}</Th>
              </tr>
            </thead>
            <tbody>
              <BreakdownRow label={t("profit.row.price")} value={u.selling_price} currency={currency} locale={locale} price={u.selling_price} cost={u.total_cost} strong />
              <BreakdownRow
                label={t("profit.row.unitCost", { cny: fmtNumber(inp.unit_cost_cny, 2), rate: fmtNumber(inp.exchange_rate, 4) })}
                value={u.unit_cost_selling}
                currency={currency}
                locale={locale}
                price={u.selling_price}
                cost={u.total_cost}
              />
              <BreakdownRow label={t("profit.row.freight")} value={u.freight} currency={currency} locale={locale} price={u.selling_price} cost={u.total_cost} />
              <BreakdownRow label={`${t("profit.row.duty")} (${fmtNumber(inp.duty_rate_pct, 1)}%)`} value={u.duty} currency={currency} locale={locale} price={u.selling_price} cost={u.total_cost} />
              <BreakdownRow label={t("profit.row.landed")} value={u.landed_cost} currency={currency} locale={locale} price={u.selling_price} cost={u.total_cost} strong />
              <BreakdownRow label={`${t("profit.row.platform")} (${fmtNumber(inp.platform_fee_pct, 1)}%)`} value={u.platform_fee} currency={currency} locale={locale} price={u.selling_price} cost={u.total_cost} />
              <BreakdownRow label={`${t("profit.row.payment")} (${fmtNumber(inp.payment_fee_pct, 1)}%)`} value={u.payment_fee} currency={currency} locale={locale} price={u.selling_price} cost={u.total_cost} />
              <BreakdownRow label={t("profit.row.marketing")} value={u.marketing} currency={currency} locale={locale} price={u.selling_price} cost={u.total_cost} />
              <BreakdownRow label={t("profit.row.other")} value={u.other_costs} currency={currency} locale={locale} price={u.selling_price} cost={u.total_cost} />
              <BreakdownRow label={t("profit.row.totalCost")} value={u.total_cost} currency={currency} locale={locale} price={u.selling_price} cost={u.total_cost} strong />
              <BreakdownRow label={t("profit.row.profit")} value={u.profit} currency={currency} locale={locale} price={u.selling_price} cost={u.total_cost} strong tone={positive ? "pos" : "neg"} />
            </tbody>
          </TableWrap>
        </Card>

        <div className="space-y-5">
          <Card className="p-5">
            <CardHeader title={t("profit.chart.title")} subtitle={currency} icon={<Calculator className="h-4.5 w-4.5" />} />
            <div className="mt-2">
              <WaterfallChart data={data} t={t} locale={locale} />
            </div>
          </Card>
        </div>
      </div>

      <div className="grid gap-5 lg:grid-cols-2">
        <VolumeCard title={t("profit.monthly")} unitsLabel={t("profit.unitsPerMonth")} data={monthly} currency={currency} locale={locale} t={t} />
        <VolumeCard title={t("profit.order")} unitsLabel={t("profit.orderQty")} data={order} currency={currency} locale={locale} t={t} />
      </div>

      <div className="grid gap-5 lg:grid-cols-2">
        <Card className="p-5">
          <CardHeader title={t("profit.classification")} icon={<Info className="h-4.5 w-4.5" />} />
          <p className="mt-2 text-[13px] leading-6 text-fg-2">{data.classification.note}</p>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            <div>
              <div className="mb-1.5 flex items-center gap-1.5 text-[11px] font-semibold tracking-wide text-success uppercase">
                <CheckCircle2 className="h-3.5 w-3.5" /> {t("profit.verified")}
              </div>
              {data.classification.verified.length ? (
                <ul className="space-y-1 text-[12.5px] leading-5 text-fg-2">
                  {data.classification.verified.map((v, i) => <li key={i}>• {v}</li>)}
                </ul>
              ) : (
                <p className="text-xs text-muted">—</p>
              )}
            </div>
            <div>
              <div className="mb-1.5 flex items-center gap-1.5 text-[11px] font-semibold tracking-wide text-warn uppercase">
                <AlertTriangle className="h-3.5 w-3.5" /> {t("profit.estimated")}
              </div>
              {data.classification.estimated.length ? (
                <ul className="space-y-1 text-[12.5px] leading-5 text-fg-2">
                  {data.classification.estimated.map((v, i) => <li key={i}>• {v}</li>)}
                </ul>
              ) : (
                <p className="text-xs text-muted">—</p>
              )}
            </div>
          </div>
          <div className="mt-4 rounded-lg border border-border bg-surface-2 px-3 py-2.5 text-xs leading-5">
            <span className="font-semibold text-fg-2">{t("profit.exchangeSource")}:</span>{" "}
            <span className="text-muted">{inp.exchange_rate_source} · 1 CNY = {fmtNumber(inp.exchange_rate, 4)} {inp.currency}</span>
          </div>
        </Card>

        <Card className="p-5">
          <CardHeader title={t("common.assumptions")} icon={<Info className="h-4.5 w-4.5" />} />
          <ul className="mt-2.5 space-y-2">
            {data.assumptions.map((a, i) => (
              <li key={i} className="flex gap-2.5 text-[13px] leading-6 text-fg-2">
                <span className="mt-2 h-1 w-1 shrink-0 rounded-full bg-primary" aria-hidden />
                <span>{a}</span>
              </li>
            ))}
          </ul>
          <p className="mt-4 text-[11.5px] text-muted">
            {t("common.generatedAt")}: {fmtDateTime(data.generated_at, locale)}
            {data.saving_id != null ? ` · #${data.saving_id}` : ""}
          </p>
        </Card>
      </div>
    </>
  );
}

function BreakdownRow({
  label, value, currency, locale, price, cost, strong, tone,
}: {
  label: string;
  value: number;
  currency: string;
  locale: string;
  price: number;
  cost: number;
  strong?: boolean;
  tone?: "pos" | "neg";
}) {
  const pricePct = price > 0 ? (value / price) * 100 : null;
  const costPct = cost > 0 ? (value / cost) * 100 : null;
  return (
    <tr className={cn(strong && "bg-surface-2/60")}>
      <Td className={cn("text-[13px]", strong ? "font-semibold text-fg" : "text-fg-2")}>{label}</Td>
      <Td align="right" className={cn("tnum font-semibold", tone === "pos" ? "text-success" : tone === "neg" ? "text-danger" : strong ? "text-fg" : "text-fg-2")}>
        {fmtMoney(value, currency, locale, 2)}
      </Td>
      <Td align="right" className="tnum text-muted">{pricePct != null ? `${fmtNumber(pricePct, 1)}%` : "—"}</Td>
      <Td align="right" className="tnum text-muted">{costPct != null ? `${fmtNumber(costPct, 1)}%` : "—"}</Td>
    </tr>
  );
}

function VolumeCard({
  title, unitsLabel, data, currency, locale, t,
}: {
  title: string;
  unitsLabel: string;
  data: { units: number; revenue: number; total_cost: number; profit: number };
  currency: string;
  locale: string;
  t: TFunc;
}) {
  return (
    <Card className="p-5">
      <CardHeader title={title} subtitle={`${fmtNumber(data.units, 0)} ${unitsLabel.toLowerCase()} · ${currency}`} />
      <dl className="mt-3 grid grid-cols-3 gap-3">
        <div className="rounded-lg border border-border bg-surface-2 px-3 py-2.5">
          <dt className="text-[11px] font-medium text-muted">{t("profit.volume.revenue")}</dt>
          <dd className="tnum mt-1 truncate text-[15px] font-semibold text-fg">{fmtMoney(data.revenue, currency, locale, 2)}</dd>
        </div>
        <div className="rounded-lg border border-border bg-surface-2 px-3 py-2.5">
          <dt className="text-[11px] font-medium text-muted">{t("profit.volume.cost")}</dt>
          <dd className="tnum mt-1 truncate text-[15px] font-semibold text-fg">{fmtMoney(data.total_cost, currency, locale, 2)}</dd>
        </div>
        <div className="rounded-lg border border-border bg-surface-2 px-3 py-2.5">
          <dt className="text-[11px] font-medium text-muted">{t("profit.volume.profit")}</dt>
          <dd className={cn("tnum mt-1 truncate text-[15px] font-semibold", data.profit >= 0 ? "text-success" : "text-danger")}>{fmtMoney(data.profit, currency, locale, 2)}</dd>
        </div>
      </dl>
    </Card>
  );
}

/* ------------------------------ Waterfall ------------------------------ */

function WaterfallChart({ data, t, locale }: { data: ProfitabilityResponse; t: TFunc; locale: string }) {
  const tokens = useChartTokens();
  const option = useMemo<EChartsOption>(() => {
    const u = data.per_unit;
    const cur = data.currency;
    type WfItem = { name: string; cost: number; kind: "total" | "cost" | "profit" };
    const rawItems: WfItem[] = [
      { name: t("profit.row.price"), cost: u.selling_price, kind: "total" },
      { name: t("profit.row.unitCost", { cny: fmtNumber(data.inputs.unit_cost_cny, 2), rate: fmtNumber(data.inputs.exchange_rate, 4) }), cost: u.unit_cost_selling, kind: "cost" },
      { name: t("profit.row.freight"), cost: u.freight, kind: "cost" },
      { name: t("profit.row.duty"), cost: u.duty, kind: "cost" },
      { name: t("profit.row.platform"), cost: u.platform_fee, kind: "cost" },
      { name: t("profit.row.payment"), cost: u.payment_fee, kind: "cost" },
      { name: t("profit.row.marketing"), cost: u.marketing, kind: "cost" },
      { name: t("profit.row.other"), cost: u.other_costs, kind: "cost" },
    ];
    const items: WfItem[] = rawItems.filter((i) => i.kind === "total" || Math.abs(i.cost) > 1e-9);

    const placeholders: number[] = [];
    const values: number[] = [];
    const colors: string[] = [];
    const labels: string[] = [];
    const names: string[] = [];
    const detail: { label: string; value: number }[] = [];

    let running = u.selling_price;
    for (const it of items) {
      if (it.kind === "total") {
        placeholders.push(0);
        values.push(it.cost);
        colors.push(tokens.palette[0]);
        labels.push(fmtMoney(it.cost, cur, locale, 2));
        names.push(it.name);
        detail.push({ label: it.name, value: it.cost });
        running = it.cost;
      } else {
        placeholders.push(running - it.cost);
        values.push(it.cost);
        colors.push(tokens.palette[3]);
        labels.push(`−${fmtMoney(it.cost, cur, locale, 2)}`);
        names.push(it.name);
        detail.push({ label: it.name, value: -it.cost });
        running -= it.cost;
      }
    }
    const profit = u.profit;
    placeholders.push(profit >= 0 ? 0 : profit);
    values.push(Math.abs(profit));
    colors.push(profit >= 0 ? tokens.palette[1] : tokens.palette[4]);
    labels.push(fmtMoney(profit, cur, locale, 2));
    names.push(t("profit.row.profit"));
    detail.push({ label: t("profit.row.profit"), value: profit });

    return {
      backgroundColor: "transparent",
      grid: { left: 6, right: 12, top: 16, bottom: 6, containLabel: true },
      tooltip: {
        trigger: "axis",
        axisPointer: { type: "shadow", shadowStyle: { color: tokens.dark ? "rgba(255,255,255,0.04)" : "rgba(10,22,40,0.04)" } },
        ...tooltipStyle(tokens),
        formatter: (params: unknown) => {
          const arr = params as { dataIndex?: number; seriesName?: string }[];
          const idx = arr?.[0]?.dataIndex ?? -1;
          const d = detail[idx];
          if (!d) return "";
          const pctVal = u.selling_price > 0 ? (d.value / u.selling_price) * 100 : null;
          return `<div style="font-weight:600;margin-bottom:2px">${escapeHtml(d.label)}</div><div><b>${escapeHtml(fmtMoney(d.value, cur, locale, 2))}</b>${pctVal != null ? ` <span style="opacity:.7">(${fmtNumber(pctVal, 1)}%)</span>` : ""}</div>`;
        },
      },
      xAxis: {
        type: "category",
        data: names,
        axisLine: { lineStyle: { color: tokens.axis } },
        axisTick: { show: false },
        axisLabel: { color: tokens.muted, fontSize: 10, interval: 0, rotate: 32, width: 78, overflow: "truncate" },
      },
      yAxis: {
        type: "value",
        splitLine: { lineStyle: { color: tokens.split } },
        axisLabel: { color: tokens.muted, fontSize: 10.5, formatter: (v: number) => fmtShort(v) },
      },
      series: [
        {
          name: t("profit.waterfallPlaceholder"),
          type: "bar",
          stack: "wf",
          silent: true,
          itemStyle: { color: "transparent" },
          emphasis: { itemStyle: { color: "transparent" } },
          data: placeholders,
          tooltip: { show: false },
        },
        {
          name: t("profit.breakdown"),
          type: "bar",
          stack: "wf",
          barMaxWidth: 34,
          data: values.map((v, i) => ({ value: v, itemStyle: { color: colors[i], borderRadius: 3 } })),
          label: { show: true, position: "top", color: tokens.muted, fontSize: 10, formatter: (p: unknown) => labels[(p as { dataIndex: number }).dataIndex] ?? "" },
        },
      ],
      legend: { show: false },
    };
  }, [data, tokens, t, locale]);

  return <EChart option={option} height={330} ariaLabel={t("profit.chart.title")} />;
}

function fmtShort(v: number): string {
  const abs = Math.abs(v);
  if (abs >= 1e6) return `${(v / 1e6).toFixed(1)}M`;
  if (abs >= 1e3) return `${(v / 1e3).toFixed(1)}K`;
  return v.toFixed(abs >= 10 ? 0 : 1);
}

/* ------------------------------ Comparison ------------------------------ */

function ComparisonPanel({
  drafts, compare, comparing, error, onAdd, onRemove, onRun, onClear, onLoad, t, locale,
}: {
  drafts: DraftScenario[];
  compare: ProfitabilityCompareResponse | null;
  comparing: boolean;
  error: unknown;
  onAdd: () => void;
  onRemove: (id: string) => void;
  onRun: () => void;
  onClear: () => void;
  onLoad: (d: DraftScenario) => void;
  t: TFunc;
  locale: string;
}) {
  const tokens = useChartTokens();
  const currencies = useMemo(() => new Set(drafts.map((d) => d.inputs.currency ?? "USD")), [drafts]);
  const mixedCurrency = currencies.size > 1;

  const chartOption = useMemo<EChartsOption>(() => {
    if (!compare) return {};
    const names = compare.scenarios.map((s) => s.name);
    return {
      backgroundColor: "transparent",
      legend: { top: 0, right: 0, itemWidth: 12, itemHeight: 8, icon: "roundRect", textStyle: { color: tokens.muted, fontSize: 11 } },
      grid: { left: 6, right: 12, top: 34, bottom: 4, containLabel: true },
      tooltip: {
        trigger: "axis",
        axisPointer: { type: "shadow", shadowStyle: { color: tokens.dark ? "rgba(255,255,255,0.04)" : "rgba(10,22,40,0.04)" } },
        ...tooltipStyle(tokens),
        formatter: (params: unknown) => {
          const arr = params as { seriesName?: string; value?: number; axisValue?: string }[];
          if (!arr?.length) return "";
          const rows = [`<div style="font-weight:600;margin-bottom:3px">${escapeHtml(arr[0].axisValue ?? "")}</div>`];
          for (const p of arr) rows.push(`<div>${escapeHtml(p.seriesName ?? "")}: <b>${escapeHtml(fmtMoney(Number(p.value), compare.currency, locale, 2))}</b></div>`);
          return rows.join("");
        },
      },
      xAxis: { type: "category", data: names, axisLine: { lineStyle: { color: tokens.axis } }, axisTick: { show: false }, axisLabel: { color: tokens.muted, fontSize: 11, interval: 0, width: 90, overflow: "truncate" } },
      yAxis: { type: "value", splitLine: { lineStyle: { color: tokens.split } }, axisLabel: { color: tokens.muted, fontSize: 10.5, formatter: (v: number) => fmtShort(v) } },
      series: [
        { name: t("profit.row.price"), type: "bar", data: compare.scenarios.map((s) => s.per_unit.selling_price), barMaxWidth: 24, itemStyle: { color: tokens.palette[0], borderRadius: [4, 4, 0, 0] } },
        { name: t("profit.row.totalCost"), type: "bar", data: compare.scenarios.map((s) => s.per_unit.total_cost), barMaxWidth: 24, itemStyle: { color: tokens.palette[3], borderRadius: [4, 4, 0, 0] } },
        { name: t("profit.row.profit"), type: "bar", data: compare.scenarios.map((s) => s.per_unit.profit), barMaxWidth: 24, itemStyle: { color: tokens.palette[1], borderRadius: [4, 4, 0, 0] } },
      ],
    };
  }, [compare, tokens, t, locale]);

  return (
    <Card className="p-5">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
        <CardHeader title={t("profit.compareTitle")} subtitle={t("profit.compareSubtitle")} icon={<GitCompareArrows className="h-4.5 w-4.5" />} />
        <div className="flex flex-wrap items-center gap-2">
          <Button type="button" variant="secondary" size="sm" onClick={onAdd}>
            <Plus className="h-3.5 w-3.5" /> {t("profit.addToCompare")}
          </Button>
          <Button type="button" size="sm" onClick={onRun} loading={comparing} disabled={drafts.length < 2 || mixedCurrency}>
            {!comparing ? <GitCompareArrows className="h-3.5 w-3.5" /> : null}
            {comparing ? t("profit.comparing") : t("profit.compareRun")}
          </Button>
          {drafts.length > 0 ? (
            <Button type="button" variant="ghost" size="sm" onClick={onClear}>
              {t("profit.compareClear")}
            </Button>
          ) : null}
        </div>
      </div>

      {mixedCurrency ? <Alert tone="warn" className="mt-3">{t("profit.compareSameCurrency")}</Alert> : null}
      {drafts.length === 1 ? <p className="mt-3 text-xs text-muted">{t("profit.compareNeedTwo")}</p> : null}

      {drafts.length === 0 ? (
        <EmptyState icon={<GitCompareArrows className="h-5 w-5" />} title={t("profit.compareEmpty")} className="py-8" />
      ) : (
        <div className="mt-4 flex flex-wrap gap-2">
          {drafts.map((d) => (
            <span key={d.id} className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-surface-2 py-1 pr-1 pl-2.5 text-[12.5px]">
              <span className="font-semibold text-fg">{d.name}</span>
              <span className="tnum text-muted">{fmtMoney(d.inputs.selling_price, d.inputs.currency ?? "USD", locale, 2)}</span>
              <button type="button" onClick={() => onLoad(d)} className="cursor-pointer rounded px-1.5 py-0.5 text-[11px] font-semibold text-primary hover:bg-primary-soft" title={t("profit.compareEditor")}>
                {t("profit.compareEditor")}
              </button>
              <button type="button" onClick={() => onRemove(d.id)} aria-label={t("profit.compareRemove")} className="flex h-5 w-5 cursor-pointer items-center justify-center rounded text-muted hover:bg-surface-3 hover:text-danger">
                <X className="h-3.5 w-3.5" />
              </button>
            </span>
          ))}
        </div>
      )}

      {error ? <ErrorState error={error} onRetry={onRun} compact className="mt-4" /> : null}

      {compare && compare.scenarios.length > 0 ? (
        <div className="mt-5 space-y-4">
          <div className="flex flex-wrap items-center gap-2 text-[13px]">
            {compare.best_scenario ? (
              <Badge tone="green"><CheckCircle2 className="h-3 w-3" /> {t("profit.compareBest")}: {compare.best_scenario}</Badge>
            ) : null}
            <span className="text-muted">{t("profit.compareBasis")}: {compare.comparison_basis}</span>
          </div>
          <div className="overflow-x-auto rounded-lg border border-border">
            <TableWrap>
              <thead>
                <tr>
                  <Th>{t("profit.scenarioName")}</Th>
                  <Th align="right">{t("profit.sellingPrice")}</Th>
                  <Th align="right">{t("profit.kpi.totalCost")}</Th>
                  <Th align="right">{t("profit.kpi.profit")}</Th>
                  <Th align="right">{t("profit.kpi.margin")}</Th>
                  <Th align="right">{t("profit.kpi.roi")}</Th>
                  <Th align="right">{t("profit.kpi.breakeven")}</Th>
                  <Th align="right">{t("profit.monthly")}</Th>
                </tr>
              </thead>
              <tbody>
                {compare.scenarios.map((s) => {
                  const best = s.name === compare.best_scenario;
                  return (
                    <tr key={s.name} className={cn(best && "bg-success-soft/50")}>
                      <Td>
                        <span className="font-semibold text-fg">{s.name}</span>
                        {best ? <Badge tone="green" className="ml-2">{t("profit.compareBest")}</Badge> : null}
                      </Td>
                      <Td align="right" className="tnum">{fmtMoney(s.per_unit.selling_price, compare.currency, locale, 2)}</Td>
                      <Td align="right" className="tnum">{fmtMoney(s.per_unit.total_cost, compare.currency, locale, 2)}</Td>
                      <Td align="right" className={cn("tnum font-semibold", s.per_unit.profit >= 0 ? "text-success" : "text-danger")}>{fmtMoney(s.per_unit.profit, compare.currency, locale, 2)}</Td>
                      <Td align="right" className="tnum">{fmtPct(s.per_unit.profit_margin_pct, 1)}</Td>
                      <Td align="right" className="tnum">{s.per_unit.roi_pct != null ? fmtPct(s.per_unit.roi_pct, 1) : "—"}</Td>
                      <Td align="right" className="tnum">{s.per_unit.break_even_price != null ? fmtMoney(s.per_unit.break_even_price, compare.currency, locale, 2) : "—"}</Td>
                      <Td align="right" className={cn("tnum font-medium", s.monthly.profit >= 0 ? "text-success" : "text-danger")}>{fmtMoney(s.monthly.profit, compare.currency, locale, 2)}</Td>
                    </tr>
                  );
                })}
              </tbody>
            </TableWrap>
          </div>
          <div>
            <EChart option={chartOption} height={280} ariaLabel={t("profit.compareTitle")} />
          </div>
        </div>
      ) : null}
    </Card>
  );
}

/* ------------------------------ Saved scenarios ------------------------------ */

function SavedScenarios({ onLoad, t, locale }: { onLoad: (s: SavedScenario) => void; t: TFunc; locale: string }) {
  const saved = useApi((signal) => api.profitability.scenarios(undefined, signal), []);
  const [deleting, setDeleting] = useState<SavedScenario | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);

  const confirmDelete = async () => {
    if (!deleting) return;
    setBusy(true);
    setError(null);
    try {
      await api.profitability.deleteScenario(deleting.id);
      setDeleting(null);
      saved.reload();
    } catch (err) {
      setError(err);
      setDeleting(null);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card className="p-5">
      <CardHeader
        title={t("profit.savedList")}
        icon={<BookmarkPlus className="h-4.5 w-4.5" />}
        action={
          <Button variant="ghost" size="sm" onClick={saved.reload} loading={saved.loading && Boolean(saved.data)}>
            {t("common.retry")}
          </Button>
        }
      />
      <div className="mt-3">
        {error ? <Alert tone="danger" className="mb-3">{describeError(error)}</Alert> : null}
        {saved.loading && !saved.data ? (
          <LoadingBlock rows={2} label={t("common.loading")} />
        ) : saved.error ? (
          <ErrorState error={saved.error} onRetry={saved.reload} compact />
        ) : !saved.data || saved.data.length === 0 ? (
          <EmptyState icon={<BookmarkPlus className="h-5 w-5" />} title={t("profit.savedEmpty")} className="py-8" />
        ) : (
          <ul className="divide-y divide-border">
            {saved.data.map((s) => (
              <li key={s.id} className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0">
                  <div className="truncate text-[13.5px] font-semibold text-fg">{s.name}</div>
                  <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-muted">
                    <span>{fmtDateTime(s.created_at, locale)}</span>
                    {s.project_id != null ? <span>· Project #{s.project_id}</span> : null}
                    {typeof s.inputs.product_id === "number" ? <span>· {t("profit.savedProduct", { id: s.inputs.product_id })}</span> : null}
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-1.5">
                  <Button size="sm" variant="secondary" onClick={() => onLoad(s)}>
                    {t("profit.savedLoad")}
                  </Button>
                  <Button size="icon" variant="dangerGhost" aria-label={t("profit.savedDelete")} title={t("profit.savedDelete")} onClick={() => setDeleting(s)}>
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>

      <ConfirmDialog
        open={Boolean(deleting)}
        title={t("profit.savedDelete")}
        message={deleting ? t("profit.savedDeleteConfirm", { name: deleting.name }) : ""}
        confirmLabel={t("common.delete")}
        cancelLabel={t("common.cancel")}
        onConfirm={confirmDelete}
        onCancel={() => setDeleting(null)}
        loading={busy}
      />
    </Card>
  );
}
