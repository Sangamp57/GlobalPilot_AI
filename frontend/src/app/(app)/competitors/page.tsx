"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle, BarChart3, CheckCircle2, Download, FileUp, Lightbulb, Pencil, Plus, Search, Swords, Target, Trash2,
} from "lucide-react";
import type { EChartsOption } from "echarts";
import { EChart, escapeHtml, tooltipStyle, useChartTokens } from "@/components/charts/EChart";
import { AuthGate } from "@/components/guards";
import { useI18n } from "@/components/providers";
import {
  Alert, Badge, Button, Card, CardHeader, ConfirmDialog, EmptyState, ErrorState, Field, Input, LoadingBlock, Modal,
  Select, SourceList, TableWrap, Td, Textarea, Th,
} from "@/components/ui";
import { api, describeError, saveBlob } from "@/lib/api";
import { useApi } from "@/lib/hooks";
import { CURRENCIES, fmtDateTime, fmtInt, fmtMoney, fmtNumber, fmtScore, pickName } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { Competitor, CompetitorAnalysis, CompetitorInput, ImportResult } from "@/lib/types";

type TFunc = ReturnType<typeof useI18n>["t"];

export default function CompetitorsPage() {
  return (
    <AuthGate>
      <CompetitorsInner />
    </AuthGate>
  );
}

const TIER_TONE: Record<string, "teal" | "blue" | "violet"> = { budget: "teal", mid: "blue", premium: "violet" };

interface CompetitorDraft {
  name: string;
  marketplace: string;
  price: string;
  currency: string;
  rating: string;
  reviews: string;
  sales: string;
  revenue: string;
  url: string;
  notes: string;
}

const EMPTY_DRAFT: CompetitorDraft = {
  name: "", marketplace: "", price: "", currency: "USD", rating: "", reviews: "", sales: "", revenue: "", url: "", notes: "",
};

function draftFrom(c: Competitor): CompetitorDraft {
  return {
    name: c.name,
    marketplace: c.marketplace,
    price: String(c.price),
    currency: c.currency || "USD",
    rating: c.rating != null ? String(c.rating) : "",
    reviews: c.reviews_count != null ? String(c.reviews_count) : "",
    sales: c.monthly_sales != null ? String(c.monthly_sales) : "",
    revenue: c.revenue_estimate != null ? String(c.revenue_estimate) : "",
    url: c.url ?? "",
    notes: c.notes ?? "",
  };
}

function optionalNumber(v: string): number | null | undefined {
  if (v.trim() === "") return undefined;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

function CompetitorsInner() {
  const { t, locale } = useI18n();
  const products = useApi((signal) => api.products.list({ limit: 100 }, signal), []);
  const [productId, setProductId] = useState<number | null>(null);
  const [tab, setTab] = useState<"analysis" | "records">("analysis");

  const [currency, setCurrency] = useState("USD");
  const [targetPrice, setTargetPrice] = useState("");
  const [includeDemo, setIncludeDemo] = useState(true);
  const [analysis, setAnalysis] = useState<CompetitorAnalysis | null>(null);
  const [analyzing, setAnalyzing] = useState(false);
  const [analysisError, setAnalysisError] = useState<unknown>(null);
  const analyzeSeq = useRef(0);

  const records = useApi((signal) => api.competitors.list(productId ?? undefined, signal), [productId], { enabled: productId != null });

  const [notice, setNotice] = useState<string | null>(null);
  const [actionError, setActionError] = useState<unknown>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Competitor | null>(null);
  const [deleting, setDeleting] = useState<Competitor | null>(null);
  const [busy, setBusy] = useState(false);
  const [importing, setImporting] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [importResult, setImportResult] = useState<ImportResult | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!products.data) return;
    const items = products.data.items;
    if (items.length === 0) return;
    if (productId == null || !items.some((p) => p.id === productId)) setProductId(items[0].id);
  }, [products.data, productId]);

  useEffect(() => {
    setAnalysis(null);
    setAnalysisError(null);
    setImportResult(null);
    setNotice(null);
    setActionError(null);
  }, [productId]);

  const flash = (msg: string) => {
    setNotice(msg);
    setActionError(null);
  };

  const runAnalyze = useCallback(async () => {
    if (!productId) return;
    const seq = ++analyzeSeq.current;
    setAnalyzing(true);
    setAnalysisError(null);
    try {
      const tp = targetPrice.trim() !== "" && Number.isFinite(Number(targetPrice)) ? Number(targetPrice) : undefined;
      const res = await api.competitors.analyze({
        product_id: productId,
        target_price: tp,
        include_demo: includeDemo,
        currency,
      });
      if (seq !== analyzeSeq.current) return;
      setAnalysis(res);
    } catch (err) {
      if (seq !== analyzeSeq.current) return;
      setAnalysisError(err);
    } finally {
      if (seq === analyzeSeq.current) setAnalyzing(false);
    }
  }, [productId, targetPrice, includeDemo, currency]);

  const onDelete = async () => {
    if (!deleting) return;
    setBusy(true);
    try {
      await api.competitors.remove(deleting.id);
      setDeleting(null);
      flash(t("comp.deleted"));
      records.reload();
    } catch (err) {
      setActionError(err);
      setDeleting(null);
    } finally {
      setBusy(false);
    }
  };

  const onImport = async (file: File) => {
    if (!productId) return;
    setImporting(true);
    setImportResult(null);
    setActionError(null);
    try {
      const res = await api.competitors.importCsv(productId, file);
      setImportResult(res);
      records.reload();
      if (res.imported > 0) setAnalysis(null);
    } catch (err) {
      setActionError(err);
    } finally {
      setImporting(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  const onExport = async () => {
    if (!productId) return;
    setExporting(true);
    setActionError(null);
    try {
      const { blob, filename } = await api.competitors.exportCsv(productId);
      saveBlob(blob, filename);
    } catch (err) {
      setActionError(err);
    } finally {
      setExporting(false);
    }
  };

  const userCount = useMemo(() => (records.data ?? []).filter((c) => c.source_type !== "demo_sample").length, [records.data]);
  const demoCount = useMemo(() => (records.data ?? []).filter((c) => c.source_type === "demo_sample").length, [records.data]);

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-fg sm:text-[28px] sm:leading-9">{t("comp.title")}</h1>
        <p className="mt-1.5 max-w-3xl text-sm leading-6 text-muted">{t("comp.subtitle")}</p>
      </div>

      {/* Controls */}
      <Card className="p-5">
        {products.loading && !products.data ? (
          <LoadingBlock rows={2} label={t("common.loading")} />
        ) : products.error ? (
          <ErrorState error={products.error} onRetry={products.reload} compact />
        ) : !products.data || products.data.items.length === 0 ? (
          <EmptyState icon={<Swords className="h-5 w-5" />} title={t("common.empty")} />
        ) : (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              runAnalyze();
            }}
            className="space-y-4"
          >
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4 xl:items-end">
              <Field label={t("comp.product")} htmlFor="cp-product" required>
                <Select id="cp-product" value={productId ?? ""} onChange={(e) => setProductId(Number(e.target.value) || null)}>
                  {products.data.items.map((p) => (
                    <option key={p.id} value={p.id}>HS {p.hs_code} · {pickName(locale, p.name_en, p.name_zh)}</option>
                  ))}
                </Select>
              </Field>
              <Field label={t("comp.currency")} htmlFor="cp-currency">
                <Select id="cp-currency" value={currency} onChange={(e) => setCurrency(e.target.value)}>
                  {CURRENCIES.map((c) => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </Select>
              </Field>
              <Field label={t("comp.targetPrice")} htmlFor="cp-target" hint={t("comp.targetPriceHint")}>
                <Input id="cp-target" type="number" inputMode="decimal" step="0.01" min="0" value={targetPrice} onChange={(e) => setTargetPrice(e.target.value)} placeholder={t("common.optional")} className="tnum" />
              </Field>
              <Button type="submit" size="lg" loading={analyzing} className="w-full">
                {!analyzing ? <Search className="h-4 w-4" /> : null}
                {analyzing ? t("comp.analyzing") : t("comp.analyze")}
              </Button>
            </div>
            <div className="flex flex-col gap-2 border-t border-border pt-3.5 sm:flex-row sm:items-center sm:justify-between">
              <label className="inline-flex cursor-pointer items-start gap-2.5 text-[13px]">
                <input type="checkbox" checked={includeDemo} onChange={(e) => setIncludeDemo(e.target.checked)} className="mt-0.5 h-4 w-4 cursor-pointer accent-[var(--primary)]" />
                <span>
                  <span className="font-medium text-fg-2">{t("comp.includeDemo")}</span>
                  <span className="block text-xs leading-5 text-muted">{t("comp.includeDemoHint")}</span>
                </span>
              </label>
              <div className="inline-flex rounded-lg border border-border bg-surface-2 p-1" role="tablist" aria-label={t("comp.title")}>
                {(["analysis", "records"] as const).map((k) => (
                  <button
                    key={k}
                    type="button"
                    role="tab"
                    aria-selected={tab === k}
                    onClick={() => setTab(k)}
                    className={cn(
                      "inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-md px-3 text-[13px] font-medium transition-colors",
                      tab === k ? "bg-surface text-fg shadow-sm ring-1 ring-border" : "text-muted hover:text-fg",
                    )}
                  >
                    {k === "analysis" ? <BarChart3 className="h-3.5 w-3.5" /> : <Swords className="h-3.5 w-3.5" />}
                    {k === "analysis" ? t("comp.tab.analysis") : t("comp.tab.records")}
                    {k === "records" && records.data ? (
                      <span className="tnum rounded bg-surface-3 px-1 text-[10px] font-semibold text-muted">{records.data.length}</span>
                    ) : null}
                  </button>
                ))}
              </div>
            </div>
          </form>
        )}
      </Card>

      {notice ? <Alert tone="success" className="items-center">{notice}</Alert> : null}
      {actionError ? <Alert tone="danger">{describeError(actionError)}</Alert> : null}

      {tab === "analysis" ? (
        <>
          {analysisError ? <ErrorState error={analysisError} onRetry={runAnalyze} title={t("common.errorTitle")} compact /> : null}
          {analyzing && !analysis ? <AnalysisSkeleton /> : null}
          {!analysis && !analyzing && !analysisError ? (
            <Card>
              <EmptyState icon={<Target className="h-5 w-5" />} title={t("comp.prompt")} />
            </Card>
          ) : null}
          {analysis ? (
            <div className={cn("space-y-5 transition-opacity", analyzing && "opacity-60")} aria-busy={analyzing}>
              <AnalysisView analysis={analysis} targetPrice={targetPrice.trim() !== "" && Number.isFinite(Number(targetPrice)) ? Number(targetPrice) : null} t={t} locale={locale} />
            </div>
          ) : null}
        </>
      ) : (
        <RecordsTab
          productId={productId}
          records={records}
          userCount={userCount}
          demoCount={demoCount}
          importing={importing}
          exporting={exporting}
          importResult={importResult}
          onDismissImport={() => setImportResult(null)}
          fileRef={fileRef}
          onImport={onImport}
          onExport={onExport}
          onAdd={() => {
            setEditing(null);
            setModalOpen(true);
          }}
          onEdit={(c) => {
            setEditing(c);
            setModalOpen(true);
          }}
          onDelete={(c) => setDeleting(c)}
          t={t}
          locale={locale}
        />
      )}

      {productId != null ? (
        <CompetitorFormModal
          open={modalOpen}
          productId={productId}
          editing={editing}
          onClose={() => setModalOpen(false)}
          onSaved={(mode) => {
            setModalOpen(false);
            flash(mode === "edit" ? t("comp.updated") : t("comp.created"));
            setAnalysis(null);
            records.reload();
          }}
        />
      ) : null}

      <ConfirmDialog
        open={Boolean(deleting)}
        title={t("common.delete")}
        message={deleting ? t("comp.deleteConfirm", { name: deleting.name }) : ""}
        confirmLabel={t("common.delete")}
        cancelLabel={t("common.cancel")}
        onConfirm={onDelete}
        onCancel={() => setDeleting(null)}
        loading={busy}
      />
    </div>
  );
}

function AnalysisSkeleton() {
  return (
    <div className="space-y-5" role="status" aria-live="polite">
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <Card key={i} className="space-y-3 p-5">
            <div className="skeleton h-3 w-20" />
            <div className="skeleton h-7 w-28" />
          </Card>
        ))}
      </div>
      <Card className="space-y-3 p-5">
        <div className="skeleton h-4 w-40" />
        <div className="skeleton h-64 w-full rounded-lg" />
      </Card>
      <span className="sr-only">Loading…</span>
    </div>
  );
}

/* ------------------------------ Records tab ------------------------------ */

function RecordsTab({
  productId, records, userCount, demoCount, importing, exporting, importResult, onDismissImport, fileRef, onImport, onExport, onAdd, onEdit, onDelete, t, locale,
}: {
  productId: number | null;
  records: ReturnType<typeof useApi<Competitor[]>>;
  userCount: number;
  demoCount: number;
  importing: boolean;
  exporting: boolean;
  importResult: ImportResult | null;
  onDismissImport: () => void;
  fileRef: React.RefObject<HTMLInputElement | null>;
  onImport: (file: File) => void;
  onExport: () => void;
  onAdd: () => void;
  onEdit: (c: Competitor) => void;
  onDelete: (c: Competitor) => void;
  t: TFunc;
  locale: "en" | "zh";
}) {
  if (productId == null) {
    return (
      <Card>
        <EmptyState icon={<Swords className="h-5 w-5" />} title={t("comp.needProduct")} />
      </Card>
    );
  }
  return (
    <Card className="overflow-hidden">
      <div className="flex flex-col gap-3 p-5 pb-4 lg:flex-row lg:items-start lg:justify-between">
        <CardHeader
          title={t("comp.records")}
          subtitle={`${t("comp.recordsHint")} · ${userCount} ${t("common.userData")}${demoCount ? ` · ${demoCount} ${t("common.demo")}` : ""}`}
          icon={<Swords className="h-4.5 w-4.5" />}
        />
        <div className="flex flex-wrap items-center gap-2">
          <input
            ref={fileRef}
            type="file"
            accept=".csv,text/csv"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) onImport(f);
            }}
          />
          <Button variant="secondary" size="sm" onClick={() => fileRef.current?.click()} loading={importing}>
            {!importing ? <FileUp className="h-3.5 w-3.5" /> : null}
            {importing ? t("comp.importing") : t("comp.import")}
          </Button>
          <Button variant="secondary" size="sm" onClick={onExport} loading={exporting} disabled={!records.data || records.data.length === 0}>
            {!exporting ? <Download className="h-3.5 w-3.5" /> : null}
            {t("comp.export")}
          </Button>
          <Button size="sm" onClick={onAdd}>
            <Plus className="h-3.5 w-3.5" /> {t("comp.add")}
          </Button>
        </div>
      </div>

      <div className="px-5 pb-4">
        <p className="text-[11.5px] leading-5 text-muted">{t("comp.csvHint")}</p>
        {importResult ? (
          <Alert tone={importResult.errors.length ? "warn" : "success"} className="mt-3" action={<button type="button" onClick={onDismissImport} className="cursor-pointer text-xs font-semibold underline underline-offset-2">{t("common.close")}</button>}>
            <div className="font-semibold">{t("comp.importResult", { imported: importResult.imported, skipped: importResult.skipped })}</div>
            {importResult.errors.length > 0 ? (
              <ul className="mt-1 list-inside list-disc text-xs">
                {importResult.errors.slice(0, 8).map((er, i) => (
                  <li key={i}>{t("comp.importErrors", { row: er.row, message: er.message })}</li>
                ))}
              </ul>
            ) : null}
          </Alert>
        ) : null}
      </div>

      {records.loading && !records.data ? (
        <LoadingBlock rows={3} label={t("common.loading")} />
      ) : records.error ? (
        <div className="p-5 pt-0"><ErrorState error={records.error} onRetry={records.reload} compact /></div>
      ) : !records.data || records.data.length === 0 ? (
        <EmptyState icon={<Swords className="h-5 w-5" />} title={t("comp.empty")} />
      ) : (
        <TableWrap>
          <thead>
            <tr>
              <Th>{t("comp.col.name")}</Th>
              <Th>{t("comp.col.marketplace")}</Th>
              <Th align="right">{t("comp.col.price")}</Th>
              <Th align="right">{t("comp.col.rating")}</Th>
              <Th align="right">{t("comp.col.reviews")}</Th>
              <Th align="right">{t("comp.col.sales")}</Th>
              <Th align="right">{t("comp.col.revenue")}</Th>
              <Th>{t("comp.col.source")}</Th>
              <Th align="right">{t("common.actions")}</Th>
            </tr>
          </thead>
          <tbody>
            {records.data.map((c) => {
              const isDemo = c.source_type === "demo_sample";
              return (
                <tr key={c.id} className={cn("transition-colors hover:bg-surface-2", isDemo && "bg-surface-2/40")}>
                  <Td>
                    <div className="flex items-center gap-2">
                      <span className="font-semibold text-fg">{c.name}</span>
                      {c.url ? (
                        <a href={c.url} target="_blank" rel="noopener noreferrer" className="text-[11px] font-medium text-primary hover:underline">
                          link
                        </a>
                      ) : null}
                    </div>
                    {c.notes ? <div className="mt-0.5 line-clamp-2 max-w-xs text-[11.5px] leading-5 text-muted">{c.notes}</div> : null}
                  </Td>
                  <Td>{c.marketplace}</Td>
                  <Td align="right" className="tnum font-semibold text-fg">{fmtMoney(c.price, c.currency, locale, 2)}</Td>
                  <Td align="right" className="tnum">{c.rating != null ? fmtNumber(c.rating, 1) : "—"}</Td>
                  <Td align="right" className="tnum">{c.reviews_count != null ? fmtInt(c.reviews_count, locale) : "—"}</Td>
                  <Td align="right" className="tnum">{c.monthly_sales != null ? fmtInt(c.monthly_sales, locale) : "—"}</Td>
                  <Td align="right" className="tnum">{c.revenue_estimate != null ? fmtNumber(c.revenue_estimate, 0) : "—"}</Td>
                  <Td>
                    {isDemo ? <Badge tone="amber" dot>{t("common.demo")}</Badge> : <Badge tone="blue" dot>{t("common.userData")}</Badge>}
                  </Td>
                  <Td align="right">
                    {isDemo ? (
                      <span className="inline-flex items-center gap-1 text-[11px] text-muted" title={t("comp.demoReadOnly")}>
                        <span className="hidden xl:inline">{t("comp.demoReadOnly")}</span>
                      </span>
                    ) : (
                      <div className="flex justify-end gap-1">
                        <Button variant="ghost" size="icon" aria-label={t("common.edit")} title={t("common.edit")} onClick={() => onEdit(c)}>
                          <Pencil className="h-4 w-4" />
                        </Button>
                        <Button variant="dangerGhost" size="icon" aria-label={t("common.delete")} title={t("common.delete")} onClick={() => onDelete(c)}>
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </div>
                    )}
                  </Td>
                </tr>
              );
            })}
          </tbody>
        </TableWrap>
      )}
    </Card>
  );
}

/* ------------------------------ Form modal ------------------------------ */

function CompetitorFormModal({
  open, productId, editing, onClose, onSaved,
}: {
  open: boolean;
  productId: number;
  editing: Competitor | null;
  onClose: () => void;
  onSaved: (mode: "create" | "edit") => void;
}) {
  const { t } = useI18n();
  const [draft, setDraft] = useState<CompetitorDraft>(EMPTY_DRAFT);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<unknown>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setDraft(editing ? draftFrom(editing) : EMPTY_DRAFT);
    setErrors({});
    setFormError(null);
  }, [open, editing]);

  const set = (k: keyof CompetitorDraft, v: string) => setDraft((prev) => ({ ...prev, [k]: v }));

  const submit = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const errs: Record<string, string> = {};
    if (draft.name.trim().length < 1) errs.name = t("comp.err.name");
    if (draft.marketplace.trim().length < 1) errs.marketplace = t("comp.err.marketplace");
    const price = Number(draft.price);
    if (!Number.isFinite(price) || price <= 0) errs.price = t("comp.err.price");
    setErrors(errs);
    if (Object.keys(errs).length > 0) return;

    const body: CompetitorInput = {
      product_id: productId,
      name: draft.name.trim(),
      marketplace: draft.marketplace.trim(),
      price,
      currency: draft.currency,
      rating: optionalNumber(draft.rating),
      reviews_count: optionalNumber(draft.reviews),
      monthly_sales: optionalNumber(draft.sales),
      revenue_estimate: optionalNumber(draft.revenue),
      url: draft.url.trim() || undefined,
      notes: draft.notes.trim() || undefined,
    };
    setSaving(true);
    setFormError(null);
    try {
      if (editing) {
        const { product_id: _pid, ...patch } = body;
        void _pid;
        await api.competitors.update(editing.id, patch);
        onSaved("edit");
      } else {
        await api.competitors.create(body);
        onSaved("create");
      }
    } catch (err) {
      setFormError(err);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={editing ? t("comp.edit") : t("comp.add")}
      size="lg"
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={saving}>{t("common.cancel")}</Button>
          <Button onClick={() => submit()} loading={saving}>{saving ? t("common.saving") : t("common.save")}</Button>
        </>
      }
    >
      <form onSubmit={submit} noValidate className="space-y-4">
        {formError ? <Alert tone="danger">{describeError(formError)}</Alert> : null}
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={t("comp.field.name")} htmlFor="cf-name" required error={errors.name}>
            <Input id="cf-name" value={draft.name} onChange={(e) => set("name", e.target.value)} maxLength={160} aria-invalid={Boolean(errors.name)} />
          </Field>
          <Field label={t("comp.field.marketplace")} htmlFor="cf-market" required error={errors.marketplace}>
            <Input id="cf-market" value={draft.marketplace} onChange={(e) => set("marketplace", e.target.value)} placeholder={t("comp.placeholder.marketplace")} maxLength={80} aria-invalid={Boolean(errors.marketplace)} />
          </Field>
          <Field label={t("comp.field.price")} htmlFor="cf-price" required error={errors.price}>
            <Input id="cf-price" type="number" step="0.01" min="0" value={draft.price} onChange={(e) => set("price", e.target.value)} className="tnum" aria-invalid={Boolean(errors.price)} />
          </Field>
          <Field label={t("comp.field.currency")} htmlFor="cf-currency">
            <Select id="cf-currency" value={draft.currency} onChange={(e) => set("currency", e.target.value)}>
              {CURRENCIES.map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </Select>
          </Field>
          <Field label={t("comp.field.rating")} htmlFor="cf-rating" hint={t("common.optional")}>
            <Input id="cf-rating" type="number" step="0.1" min="0" max="5" value={draft.rating} onChange={(e) => set("rating", e.target.value)} className="tnum" />
          </Field>
          <Field label={t("comp.field.reviews")} htmlFor="cf-reviews" hint={t("common.optional")}>
            <Input id="cf-reviews" type="number" step="1" min="0" value={draft.reviews} onChange={(e) => set("reviews", e.target.value)} className="tnum" />
          </Field>
          <Field label={t("comp.field.sales")} htmlFor="cf-sales" hint={t("common.optional")}>
            <Input id="cf-sales" type="number" step="1" min="0" value={draft.sales} onChange={(e) => set("sales", e.target.value)} className="tnum" />
          </Field>
          <Field label={t("comp.field.revenue")} htmlFor="cf-revenue" hint={t("common.optional")}>
            <Input id="cf-revenue" type="number" step="0.01" min="0" value={draft.revenue} onChange={(e) => set("revenue", e.target.value)} className="tnum" />
          </Field>
        </div>
        <Field label={t("comp.field.url")} htmlFor="cf-url" hint={t("common.optional")}>
          <Input id="cf-url" type="url" value={draft.url} onChange={(e) => set("url", e.target.value)} placeholder="https://…" />
        </Field>
        <Field label={t("comp.field.notes")} htmlFor="cf-notes" hint={t("common.optional")}>
          <Textarea id="cf-notes" rows={2} value={draft.notes} onChange={(e) => set("notes", e.target.value)} maxLength={500} />
        </Field>
      </form>
    </Modal>
  );
}

/* ------------------------------ Analysis view ------------------------------ */

function AnalysisView({ analysis, targetPrice, t, locale }: { analysis: CompetitorAnalysis; targetPrice: number | null; t: TFunc; locale: "en" | "zh" }) {
  const tokens = useChartTokens();
  const cur = analysis.currency;
  const { stats } = analysis;
  const money = (v: number | null | undefined, digits = 2) => (v == null ? "—" : fmtMoney(v, cur, locale, digits));
  const hasTarget = targetPrice != null && Number.isFinite(targetPrice) && targetPrice > 0;

  const bandOption = useMemo<EChartsOption>(() => {
    const order = ["budget", "mid", "premium"] as const;
    const colors = [tokens.palette[1], tokens.palette[0], tokens.palette[5] ?? tokens.palette[4]];
    const bands = order.map((key) => analysis.price_bands.find((b) => b.band === key)).filter((b): b is NonNullable<typeof b> => Boolean(b));
    if (bands.length === 0) return {};
    return {
      backgroundColor: "transparent",
      tooltip: {
        trigger: "item",
        ...tooltipStyle(tokens),
        formatter: (p: unknown) => {
          const d = p as { name?: string; value?: number; percent?: number; data?: { band?: (typeof order)[number] } };
          const b = analysis.price_bands.find((x) => x.band === d.data?.band);
          if (!b) return "";
          const range = b.min != null || b.max != null ? `${b.min != null ? fmtMoney(b.min, cur, locale, 2) : "…"} – ${b.max != null ? fmtMoney(b.max, cur, locale, 2) : "…"}` : "";
          return `<div style="font-weight:600;margin-bottom:2px">${escapeHtml(d.name ?? "")}</div><div>${escapeHtml(range)}</div><div>${b.count} · ${fmtNumber(b.share_pct, 1)}%</div>`;
        },
      },
      legend: { bottom: 0, itemWidth: 10, itemHeight: 10, icon: "circle", textStyle: { color: tokens.muted, fontSize: 11 } },
      series: [
        {
          type: "pie",
          radius: ["48%", "72%"],
          center: ["50%", "44%"],
          avoidLabelOverlap: true,
          itemStyle: { borderColor: tokens.surface, borderWidth: 2, borderRadius: 4 },
          label: { show: true, color: tokens.text, fontSize: 11, formatter: (p: unknown) => `${fmtNumber((p as { percent?: number }).percent ?? 0, 0)}%` },
          data: bands.map((b, i) => ({
            name: `${t(`comp.band.${b.band}` as "comp.band.budget")} (${b.count})`,
            value: b.count,
            band: b.band,
            itemStyle: { color: colors[i % colors.length] },
          })),
        },
      ],
    };
  }, [analysis.price_bands, tokens, t, locale, cur]);

  const positionOption = useMemo<EChartsOption>(() => {
    const rows = [...analysis.positioning].sort((a, b) => a.price_index - b.price_index);
    const tierColors: Record<string, string> = { budget: tokens.palette[1], mid: tokens.palette[0], premium: tokens.palette[5] ?? tokens.palette[4] };
    return {
      backgroundColor: "transparent",
      grid: { left: 8, right: 40, top: 12, bottom: 6, containLabel: true },
      tooltip: {
        trigger: "axis",
        axisPointer: { type: "shadow", shadowStyle: { color: tokens.dark ? "rgba(255,255,255,0.04)" : "rgba(10,22,40,0.04)" } },
        ...tooltipStyle(tokens),
        formatter: (params: unknown) => {
          const arr = params as { dataIndex?: number; value?: number }[];
          const p = rows[arr?.[0]?.dataIndex ?? -1];
          if (!p) return "";
          return `<div style="font-weight:600;margin-bottom:2px">${escapeHtml(p.name)}</div><div>${escapeHtml(p.marketplace)} · ${escapeHtml(fmtMoney(p.price, cur, locale, 2))}</div><div>${escapeHtml(t("comp.col.index"))}: <b>${fmtNumber(p.price_index, 0)}</b> · ${escapeHtml(t(`comp.band.${p.tier}` as "comp.band.budget"))}</div>${p.rating != null ? `<div>${escapeHtml(t("comp.col.rating"))}: <b>${fmtNumber(p.rating, 1)}</b></div>` : ""}`;
        },
      },
      xAxis: {
        type: "value",
        splitLine: { lineStyle: { color: tokens.split } },
        axisLabel: { color: tokens.muted, fontSize: 10.5, formatter: (v: number) => `${v}` },
      },
      yAxis: {
        type: "category",
        data: rows.map((r) => r.name),
        axisLine: { lineStyle: { color: tokens.axis } },
        axisTick: { show: false },
        axisLabel: { color: tokens.muted, fontSize: 11, width: 120, overflow: "truncate" },
      },
      series: [
        {
          type: "bar",
          barMaxWidth: 22,
          data: rows.map((r) => ({
            value: Math.round(r.price_index * 10) / 10,
            itemStyle: { color: tierColors[r.tier] ?? tokens.palette[0], borderRadius: [0, 4, 4, 0] },
          })),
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
  }, [analysis.positioning, tokens, t, locale, cur]);

  return (
    <>
      {/* Summary */}
      <Card className="p-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-lg font-semibold tracking-tight text-fg">{pickName(locale, analysis.product.name_en, analysis.product.name_zh)}</h2>
              <Badge tone="neutral">HS {analysis.product.hs_code}</Badge>
              <Badge tone={analysis.count > 0 ? "blue" : "amber"}>{t("comp.analysisReady", { n: analysis.count })}</Badge>
            </div>
            <p className="mt-1 text-xs text-muted">
              {t("common.generatedAt")}: {fmtDateTime(analysis.generated_at, locale)} · {cur}
              {stats.converted_records > 0 ? ` · ${t("comp.stats.converted", { n: stats.converted_records, currency: cur })}` : ""}
            </p>
          </div>
          {analysis.count === 0 ? <Badge tone="amber" dot>{t("comp.emptyAnalysis")}</Badge> : null}
        </div>

        {analysis.count === 0 ? (
          <Alert tone="info" className="mt-4">{analysis.disclaimer}</Alert>
        ) : (
          <>
            <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
              <StatTile label={t("comp.stats.count")} value={fmtInt(analysis.count, locale)} />
              <StatTile label={t("comp.stats.median")} value={money(stats.median_price)} accent />
              <StatTile label={t("comp.stats.mean")} value={money(stats.mean_price)} sub={`σ ${fmtNumber(stats.price_std, 2)}`} />
              <StatTile label={t("comp.stats.range")} value={`${money(stats.min_price)} – ${money(stats.max_price)}`} />
              <StatTile label={t("comp.stats.rating")} value={stats.avg_rating != null ? `${fmtNumber(stats.avg_rating, 2)} / 5` : "—"} />
              <StatTile label={t("comp.col.reviews")} value={stats.avg_reviews != null ? fmtInt(stats.avg_reviews, locale) : "—"} />
              <StatTile label={t("comp.stats.sales")} value={stats.total_monthly_sales != null ? fmtInt(stats.total_monthly_sales, locale) : "—"} />
              {hasTarget ? (
                <StatTile
                  label={t("comp.targetPrice")}
                  value={money(targetPrice)}
                  sub={stats.median_price > 0 ? `${t("comp.col.index")}: ${fmtNumber((targetPrice! / stats.median_price) * 100, 0)}` : undefined}
                />
              ) : null}
            </div>
          </>
        )}
      </Card>

      {analysis.count > 0 ? (
        <>
          {/* Bands + positioning chart */}
          <div className="grid gap-5 xl:grid-cols-[minmax(0,380px)_1fr]">
            <Card className="p-5">
              <CardHeader title={t("comp.bands.title")} subtitle={cur} icon={<BarChart3 className="h-4.5 w-4.5" />} />
              <div className="mt-2">
                <EChart option={bandOption} height={230} ariaLabel={t("comp.bands.title")} />
              </div>
              <div className="mt-3 overflow-x-auto rounded-lg border border-border">
                <TableWrap>
                  <thead>
                    <tr>
                      <Th>{t("comp.bands.band")}</Th>
                      <Th align="right">{t("comp.bands.range")}</Th>
                      <Th align="right">{t("comp.bands.count")}</Th>
                      <Th align="right">{t("comp.bands.share")}</Th>
                    </tr>
                  </thead>
                  <tbody>
                    {(["budget", "mid", "premium"] as const).map((key) => {
                      const b = analysis.price_bands.find((x) => x.band === key);
                      return (
                        <tr key={key}>
                          <Td><Badge tone={TIER_TONE[key]}>{t(`comp.band.${key}` as "comp.band.budget")}</Badge></Td>
                          <Td align="right" className="tnum text-[12px]">
                            {b && (b.min != null || b.max != null)
                              ? `${b.min != null ? fmtMoney(b.min, cur, locale, 2) : "…"} – ${b.max != null ? fmtMoney(b.max, cur, locale, 2) : "…"}`
                              : "—"}
                          </Td>
                          <Td align="right" className="tnum">{b ? b.count : 0}</Td>
                          <Td align="right" className="tnum font-semibold text-fg">{b ? `${fmtNumber(b.share_pct, 1)}%` : "—"}</Td>
                        </tr>
                      );
                    })}
                  </tbody>
                </TableWrap>
              </div>
            </Card>

            <Card className="p-5">
              <CardHeader
                title={t("comp.chart.position")}
                subtitle={t("comp.chart.positionSub")}
                icon={<Target className="h-4.5 w-4.5" />}
                action={hasTarget && stats.median_price > 0 ? <Badge tone="amber">{t("comp.chart.target")}: {fmtNumber((targetPrice! / stats.median_price) * 100, 0)}</Badge> : null}
              />
              <div className="mt-2">
                <EChart option={positionOption} height={Math.max(260, Math.min(520, analysis.positioning.length * 34 + 60))} ariaLabel={t("comp.chart.position")} />
              </div>
              <div className="mt-1 flex flex-wrap items-center gap-3 text-[11px] text-muted">
                {(["budget", "mid", "premium"] as const).map((k) => (
                  <span key={k} className="inline-flex items-center gap-1.5"><span className="h-2 w-2 rounded-full" style={{ background: k === "budget" ? tokens.palette[1] : k === "mid" ? tokens.palette[0] : (tokens.palette[5] ?? tokens.palette[4]) }} /> {t(`comp.band.${k}` as "comp.band.budget")}</span>
                ))}
                <span>· {t("comp.chart.median")} = 100</span>
              </div>
            </Card>
          </div>

          {/* Positioning table */}
          <Card className="overflow-hidden">
            <div className="p-5 pb-4">
              <CardHeader title={t("comp.positioning.title")} subtitle={cur} icon={<Swords className="h-4.5 w-4.5" />} />
            </div>
            <TableWrap>
              <thead>
                <tr>
                  <Th>#</Th>
                  <Th>{t("comp.col.name")}</Th>
                  <Th>{t("comp.col.marketplace")}</Th>
                  <Th align="right">{t("comp.col.price")}</Th>
                  <Th align="right">{t("comp.col.index")}</Th>
                  <Th align="center">{t("comp.col.tier")}</Th>
                  <Th align="right">{t("comp.col.rating")}</Th>
                  <Th align="right">{t("comp.col.reviews")}</Th>
                  <Th align="right">{t("comp.col.sales")}</Th>
                  <Th align="right">{t("comp.col.value")}</Th>
                  <Th>{t("comp.col.source")}</Th>
                </tr>
              </thead>
              <tbody>
                {analysis.positioning.map((p, i) => (
                  <tr key={p.competitor_id} className="transition-colors hover:bg-surface-2">
                    <Td className="tnum text-muted">{i + 1}</Td>
                    <Td className="font-semibold text-fg">{p.name}</Td>
                    <Td>{p.marketplace}</Td>
                    <Td align="right" className="tnum font-semibold text-fg">{fmtMoney(p.price, cur, locale, 2)}</Td>
                    <Td align="right" className={cn("tnum font-medium", p.price_index > 100 ? "text-warn" : "text-accent")}>{fmtNumber(p.price_index, 0)}</Td>
                    <Td align="center"><Badge tone={TIER_TONE[p.tier] ?? "neutral"}>{t(`comp.band.${p.tier}` as "comp.band.budget")}</Badge></Td>
                    <Td align="right" className="tnum">{p.rating != null ? fmtNumber(p.rating, 1) : "—"}</Td>
                    <Td align="right" className="tnum">{p.reviews_count != null ? fmtInt(p.reviews_count, locale) : "—"}</Td>
                    <Td align="right" className="tnum">{p.monthly_sales != null ? fmtInt(p.monthly_sales, locale) : "—"}</Td>
                    <Td align="right" className="tnum">{p.value_score != null ? fmtScore(p.value_score, 0) : "—"}</Td>
                    <Td>
                      {p.source_type === "demo_sample" ? <Badge tone="amber" dot>{t("comp.badge.demo")}</Badge> : <Badge tone="blue" dot>{t("common.userData")}</Badge>}
                    </Td>
                  </tr>
                ))}
              </tbody>
            </TableWrap>
          </Card>

          {/* Opportunities + evidence */}
          <div className="grid gap-5 xl:grid-cols-2">
            <Card className="p-5">
              <CardHeader title={t("comp.opportunities")} icon={<Lightbulb className="h-4.5 w-4.5" />} />
              {analysis.opportunities.length === 0 ? (
                <EmptyState icon={<Lightbulb className="h-5 w-5" />} title={t("common.empty")} className="py-6" />
              ) : (
                <ul className="mt-3 space-y-2.5">
                  {analysis.opportunities.map((o, i) => (
                    <li key={i} className="flex gap-2.5 text-[13.5px] leading-6 text-fg-2">
                      <CheckCircle2 className="mt-1 h-4 w-4 shrink-0 text-accent" />
                      <span>{o}</span>
                    </li>
                  ))}
                </ul>
              )}
            </Card>

            <Card className="overflow-hidden">
              <div className="p-5 pb-4">
                <CardHeader title={t("comp.evidence")} icon={<BarChart3 className="h-4.5 w-4.5" />} />
              </div>
              {analysis.evidence.length === 0 ? (
                <EmptyState icon={<BarChart3 className="h-5 w-5" />} title={t("common.empty")} />
              ) : (
                <TableWrap>
                  <thead>
                    <tr>
                      <Th>{t("comp.evidence.label")}</Th>
                      <Th align="right">{t("comp.evidence.value")}</Th>
                      <Th>{t("comp.evidence.source")}</Th>
                    </tr>
                  </thead>
                  <tbody>
                    {analysis.evidence.map((ev, i) => (
                      <tr key={i}>
                        <Td className="text-fg-2">{ev.label}</Td>
                        <Td align="right" className="tnum font-semibold text-fg">{ev.value}</Td>
                        <Td className="text-[12px] text-muted">{ev.source}</Td>
                      </tr>
                    ))}
                  </tbody>
                </TableWrap>
              )}
            </Card>
          </div>
        </>
      ) : null}

      <Card className="p-5">
        <div className="flex items-start gap-2.5 rounded-lg border border-warn/30 bg-warn-soft px-3.5 py-3 text-[13px] leading-6 text-fg-2">
          <AlertTriangle className="mt-1 h-4 w-4 shrink-0 text-warn" />
          <div>
            <div className="text-[11px] font-semibold tracking-wide text-warn uppercase">{t("common.disclaimer")}</div>
            <p className="mt-0.5">{analysis.disclaimer}</p>
          </div>
        </div>
        {analysis.sources.length > 0 ? (
          <div className="mt-4">
            <div className="mb-1.5 text-xs font-semibold tracking-wide text-muted uppercase">{t("common.sources")}</div>
            <SourceList sources={analysis.sources} />
          </div>
        ) : null}
      </Card>
    </>
  );
}

function StatTile({ label, value, sub, accent }: { label: string; value: string; sub?: string; accent?: boolean }) {
  return (
    <div className="rounded-lg border border-border bg-surface-2 px-3.5 py-3">
      <div className="text-[11px] font-medium tracking-wide text-muted uppercase">{label}</div>
      <div className={cn("tnum mt-1 truncate text-[17px] font-semibold tracking-tight", accent ? "text-primary" : "text-fg")} title={value}>{value}</div>
      {sub ? <div className="tnum mt-0.5 truncate text-[11.5px] text-muted">{sub}</div> : null}
    </div>
  );
}
