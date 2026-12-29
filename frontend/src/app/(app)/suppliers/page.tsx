"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle, BarChart3, Download, Factory, FileUp, Pencil, Plus, RotateCcw, ShieldCheck, SlidersHorizontal, Trash2,
} from "lucide-react";
import type { EChartsOption } from "echarts";
import { EChart, escapeHtml, tooltipStyle, useChartTokens } from "@/components/charts/EChart";
import { AuthGate } from "@/components/guards";
import { useI18n } from "@/components/providers";
import {
  Alert, Badge, Button, Card, CardHeader, ConfirmDialog, EmptyState, ErrorState, Field, GradeBadge, Input, LoadingBlock, Modal,
  ScoreBar, Select, SourceList, TableWrap, Td, Textarea, Th,
} from "@/components/ui";
import { api, describeError, saveBlob } from "@/lib/api";
import { useApi } from "@/lib/hooks";
import { CURRENCIES, fmtDateTime, fmtInt, fmtMoney, fmtNumber, fmtScore } from "@/lib/format";
import { cn, normalizeWeights } from "@/lib/utils";
import type {
  Grade, ImportResult, Supplier, SupplierEvaluation, SupplierEvaluationResult, SupplierInput, SupplierWeights,
} from "@/lib/types";

type TFunc = ReturnType<typeof useI18n>["t"];
type CompKey = keyof SupplierWeights;

const COMP_KEYS: CompKey[] = ["price", "delivery", "reliability", "quality"];
const DEFAULT_WEIGHTS: SupplierWeights = { price: 30, delivery: 20, reliability: 30, quality: 20 };
const VERIFY_TONE: Record<string, "amber" | "blue" | "green"> = { demo_sample: "amber", user_provided: "blue", document_verified: "green" };

export default function SuppliersPage() {
  return (
    <AuthGate>
      <SuppliersInner />
    </AuthGate>
  );
}

interface SupplierDraft {
  name: string;
  countryCode: string;
  contact: string;
  price: string;
  currency: string;
  moq: string;
  leadTime: string;
  onTime: string;
  defect: string;
  certifications: string;
  verificationStatus: "user_provided" | "document_verified";
  verifiedSource: string;
  notes: string;
}

const EMPTY_DRAFT: SupplierDraft = {
  name: "", countryCode: "", contact: "", price: "", currency: "CNY", moq: "", leadTime: "30", onTime: "", defect: "",
  certifications: "", verificationStatus: "user_provided", verifiedSource: "", notes: "",
};

function draftFrom(s: Supplier): SupplierDraft {
  return {
    name: s.name,
    countryCode: s.country_code ?? "",
    contact: s.contact ?? "",
    price: String(s.price_per_unit),
    currency: s.currency || "CNY",
    moq: s.moq != null ? String(s.moq) : "",
    leadTime: String(s.lead_time_days),
    onTime: s.on_time_rate_pct != null ? String(s.on_time_rate_pct) : "",
    defect: s.defect_rate_pct != null ? String(s.defect_rate_pct) : "",
    certifications: s.certifications ?? "",
    verificationStatus: s.verification_status === "document_verified" ? "document_verified" : "user_provided",
    verifiedSource: s.verified_source ?? "",
    notes: s.notes ?? "",
  };
}

function optNum(v: string): number | null | undefined {
  if (v.trim() === "") return undefined;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

function SuppliersInner() {
  const { t, locale } = useI18n();
  const products = useApi((signal) => api.products.list({ limit: 100 }, signal), []);
  const [productId, setProductId] = useState<number | null>(null);
  const [tab, setTab] = useState<"analysis" | "records">("analysis");
  const [includeDemo, setIncludeDemo] = useState(true);
  const [weights, setWeights] = useState<SupplierWeights>(DEFAULT_WEIGHTS);
  const [evaluation, setEvaluation] = useState<SupplierEvaluation | null>(null);
  const [evaluating, setEvaluating] = useState(false);
  const [evalError, setEvalError] = useState<unknown>(null);
  const evalSeq = useRef(0);

  const records = useApi((signal) => api.suppliers.list(productId ?? undefined, signal), [productId], { enabled: productId != null });

  const [notice, setNotice] = useState<string | null>(null);
  const [actionError, setActionError] = useState<unknown>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Supplier | null>(null);
  const [deleting, setDeleting] = useState<Supplier | null>(null);
  const [busy, setBusy] = useState(false);
  const [importing, setImporting] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [importResult, setImportResult] = useState<ImportResult | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const normalized = useMemo(() => normalizeWeights(weights), [weights]);

  useEffect(() => {
    if (!products.data) return;
    const items = products.data.items;
    if (items.length === 0) return;
    if (productId == null || !items.some((p) => p.id === productId)) setProductId(items[0].id);
  }, [products.data, productId]);

  useEffect(() => {
    setEvaluation(null);
    setEvalError(null);
    setImportResult(null);
    setNotice(null);
    setActionError(null);
  }, [productId]);

  const flash = (msg: string) => {
    setNotice(msg);
    setActionError(null);
  };

  const runEvaluate = useCallback(async () => {
    if (!productId) return;
    const seq = ++evalSeq.current;
    setEvaluating(true);
    setEvalError(null);
    try {
      const res = await api.suppliers.evaluate({
        product_id: productId,
        include_demo: includeDemo,
        weights: {
          price: Math.round(normalized.price * 10000) / 10000,
          delivery: Math.round(normalized.delivery * 10000) / 10000,
          reliability: Math.round(normalized.reliability * 10000) / 10000,
          quality: Math.round(normalized.quality * 10000) / 10000,
        },
      });
      if (seq !== evalSeq.current) return;
      setEvaluation(res);
    } catch (err) {
      if (seq !== evalSeq.current) return;
      setEvalError(err);
    } finally {
      if (seq === evalSeq.current) setEvaluating(false);
    }
  }, [productId, includeDemo, normalized]);

  const onDelete = async () => {
    if (!deleting) return;
    setBusy(true);
    try {
      await api.suppliers.remove(deleting.id);
      setDeleting(null);
      flash(t("sup.deleted"));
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
      const res = await api.suppliers.importCsv(productId, file);
      setImportResult(res);
      records.reload();
      if (res.imported > 0) setEvaluation(null);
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
      const { blob, filename } = await api.suppliers.exportCsv(productId);
      saveBlob(blob, filename);
    } catch (err) {
      setActionError(err);
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-fg sm:text-[28px] sm:leading-9">{t("sup.title")}</h1>
        <p className="mt-1.5 max-w-3xl text-sm leading-6 text-muted">{t("sup.subtitle")}</p>
      </div>

      <Card className="p-5">
        {products.loading && !products.data ? (
          <LoadingBlock rows={2} label={t("common.loading")} />
        ) : products.error ? (
          <ErrorState error={products.error} onRetry={products.reload} compact />
        ) : !products.data || products.data.items.length === 0 ? (
          <EmptyState icon={<Factory className="h-5 w-5" />} title={t("common.empty")} />
        ) : (
          <div className="space-y-5">
            <div className="grid gap-4 lg:grid-cols-[1.3fr_1fr_auto] lg:items-end">
              <Field label={t("sup.product")} htmlFor="sp-product" required>
                <Select id="sp-product" value={productId ?? ""} onChange={(e) => setProductId(Number(e.target.value) || null)}>
                  {products.data.items.map((p) => (
                    <option key={p.id} value={p.id}>HS {p.hs_code} · {locale === "zh" ? p.name_zh : p.name_en}</option>
                  ))}
                </Select>
              </Field>
              <div className="flex flex-col justify-end gap-1.5">
                <span className="text-[13px] leading-5 font-medium text-fg-2">{t("sup.includeDemo")}</span>
                <label className="inline-flex h-9 cursor-pointer items-center gap-2.5 rounded-lg border border-border bg-surface px-3 text-sm text-fg-2">
                  <input type="checkbox" checked={includeDemo} onChange={(e) => setIncludeDemo(e.target.checked)} className="h-4 w-4 cursor-pointer accent-[var(--primary)]" />
                  {includeDemo ? t("common.all") : t("common.userData")}
                </label>
              </div>
              <Button size="lg" onClick={runEvaluate} loading={evaluating} className="w-full lg:w-auto">
                {!evaluating ? <ShieldCheck className="h-4 w-4" /> : null}
                {evaluating ? t("sup.evaluating") : t("sup.evaluate")}
              </Button>
            </div>

            <div>
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-[13px] font-medium text-fg-2">
                  <SlidersHorizontal className="h-3.5 w-3.5 text-muted" /> {t("sup.weights.title")}
                </div>
                <button
                  type="button"
                  onClick={() => setWeights(DEFAULT_WEIGHTS)}
                  className="inline-flex cursor-pointer items-center gap-1 text-xs font-semibold text-primary underline-offset-2 hover:underline"
                >
                  <RotateCcw className="h-3 w-3" /> {t("sup.weightsReset")}
                </button>
              </div>
              <div className="grid gap-x-6 gap-y-3 rounded-lg border border-border bg-surface-2 p-4 sm:grid-cols-2 lg:grid-cols-4">
                {COMP_KEYS.map((key) => (
                  <div key={key}>
                    <div className="mb-1 flex items-baseline justify-between gap-2">
                      <label htmlFor={`sw-${key}`} className="text-[12.5px] font-medium text-fg-2">{t(`sup.weights.${key}` as "sup.weights.price")}</label>
                      <span className="tnum text-xs font-semibold text-primary">{(normalized[key] * 100).toFixed(0)}%</span>
                    </div>
                    <input
                      id={`sw-${key}`}
                      type="range"
                      min={0}
                      max={60}
                      step={1}
                      value={weights[key]}
                      onChange={(e) => setWeights((prev) => ({ ...prev, [key]: Number(e.target.value) }))}
                      className="gp-range"
                    />
                  </div>
                ))}
              </div>
              <p className="mt-1.5 text-xs leading-5 text-muted">{t("sup.weightsHint")} · {t("sup.formula")}</p>
            </div>

            <div className="flex justify-end border-t border-border pt-4">
              <div className="inline-flex rounded-lg border border-border bg-surface-2 p-1" role="tablist" aria-label={t("sup.title")}>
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
                    {k === "analysis" ? <BarChart3 className="h-3.5 w-3.5" /> : <Factory className="h-3.5 w-3.5" />}
                    {k === "analysis" ? t("sup.tab.analysis") : t("sup.tab.records")}
                    {k === "records" && records.data ? (
                      <span className="tnum rounded bg-surface-3 px-1 text-[10px] font-semibold text-muted">{records.data.length}</span>
                    ) : null}
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}
      </Card>

      {notice ? <Alert tone="success" className="items-center">{notice}</Alert> : null}
      {actionError ? <Alert tone="danger">{describeError(actionError)}</Alert> : null}

      {tab === "analysis" ? (
        <>
          {evalError ? <ErrorState error={evalError} onRetry={runEvaluate} title={t("common.errorTitle")} compact /> : null}
          {evaluating && !evaluation ? <EvalSkeleton /> : null}
          {!evaluation && !evaluating && !evalError ? (
            <Card>
              <EmptyState icon={<ShieldCheck className="h-5 w-5" />} title={t("sup.prompt")} />
            </Card>
          ) : null}
          {evaluation ? (
            <div className={cn("space-y-5 transition-opacity", evaluating && "opacity-60")} aria-busy={evaluating}>
              <EvaluationView data={evaluation} t={t} locale={locale} />
            </div>
          ) : null}
        </>
      ) : (
        <RecordsTab
          productId={productId}
          records={records}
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
          onEdit={(s) => {
            setEditing(s);
            setModalOpen(true);
          }}
          onDelete={(s) => setDeleting(s)}
          t={t}
          locale={locale}
        />
      )}

      {productId != null ? (
        <SupplierFormModal
          open={modalOpen}
          productId={productId}
          editing={editing}
          onClose={() => setModalOpen(false)}
          onSaved={(mode) => {
            setModalOpen(false);
            flash(mode === "edit" ? t("sup.updated") : t("sup.created"));
            setEvaluation(null);
            records.reload();
          }}
        />
      ) : null}

      <ConfirmDialog
        open={Boolean(deleting)}
        title={t("common.delete")}
        message={deleting ? t("sup.deleteConfirm", { name: deleting.name }) : ""}
        confirmLabel={t("common.delete")}
        cancelLabel={t("common.cancel")}
        onConfirm={onDelete}
        onCancel={() => setDeleting(null)}
        loading={busy}
      />
    </div>
  );
}

function EvalSkeleton() {
  return (
    <Card className="space-y-3 p-5" role="status" aria-live="polite">
      <div className="skeleton h-4 w-48" />
      {Array.from({ length: 5 }).map((_, i) => (
        <div key={i} className="skeleton h-11 w-full" />
      ))}
      <span className="sr-only">Loading…</span>
    </Card>
  );
}

/* ------------------------------ Records tab ------------------------------ */

function RecordsTab({
  productId, records, importing, exporting, importResult, onDismissImport, fileRef, onImport, onExport, onAdd, onEdit, onDelete, t, locale,
}: {
  productId: number | null;
  records: ReturnType<typeof useApi<Supplier[]>>;
  importing: boolean;
  exporting: boolean;
  importResult: ImportResult | null;
  onDismissImport: () => void;
  fileRef: React.RefObject<HTMLInputElement | null>;
  onImport: (file: File) => void;
  onExport: () => void;
  onAdd: () => void;
  onEdit: (s: Supplier) => void;
  onDelete: (s: Supplier) => void;
  t: TFunc;
  locale: "en" | "zh";
}) {
  if (productId == null) {
    return (
      <Card>
        <EmptyState icon={<Factory className="h-5 w-5" />} title={t("sup.needProduct")} />
      </Card>
    );
  }
  return (
    <Card className="overflow-hidden">
      <div className="flex flex-col gap-3 p-5 pb-4 lg:flex-row lg:items-start lg:justify-between">
        <CardHeader title={t("sup.records")} subtitle={t("sup.recordsHint")} icon={<Factory className="h-4.5 w-4.5" />} />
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
            {importing ? t("sup.importing") : t("sup.import")}
          </Button>
          <Button variant="secondary" size="sm" onClick={onExport} loading={exporting} disabled={!records.data || records.data.length === 0}>
            {!exporting ? <Download className="h-3.5 w-3.5" /> : null}
            {t("sup.export")}
          </Button>
          <Button size="sm" onClick={onAdd}>
            <Plus className="h-3.5 w-3.5" /> {t("sup.add")}
          </Button>
        </div>
      </div>

      <div className="px-5 pb-4">
        <p className="text-[11.5px] leading-5 text-muted">{t("sup.csvHint")}</p>
        {importResult ? (
          <Alert tone={importResult.errors.length ? "warn" : "success"} className="mt-3" action={<button type="button" onClick={onDismissImport} className="cursor-pointer text-xs font-semibold underline underline-offset-2">{t("common.close")}</button>}>
            <div className="font-semibold">{t("sup.importResult", { imported: importResult.imported, skipped: importResult.skipped })}</div>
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
        <EmptyState icon={<Factory className="h-5 w-5" />} title={t("sup.empty")} />
      ) : (
        <TableWrap>
          <thead>
            <tr>
              <Th>{t("sup.col.name")}</Th>
              <Th>{t("sup.col.country")}</Th>
              <Th align="right">{t("sup.col.price")}</Th>
              <Th align="right">{t("sup.col.moq")}</Th>
              <Th align="right">{t("sup.col.leadTime")}</Th>
              <Th align="right">{t("sup.col.onTime")}</Th>
              <Th align="right">{t("sup.col.defect")}</Th>
              <Th>{t("sup.col.certifications")}</Th>
              <Th>{t("sup.col.status")}</Th>
              <Th align="right">{t("common.actions")}</Th>
            </tr>
          </thead>
          <tbody>
            {records.data.map((s) => {
              const isDemo = s.verification_status === "demo_sample";
              return (
                <tr key={s.id} className={cn("transition-colors hover:bg-surface-2", isDemo && "bg-surface-2/40")}>
                  <Td>
                    <div className="font-semibold text-fg">{s.name}</div>
                    {s.contact ? <div className="mt-0.5 text-[11.5px] text-muted">{s.contact}</div> : null}
                    {s.notes ? <div className="mt-0.5 line-clamp-2 max-w-xs text-[11.5px] leading-5 text-muted">{s.notes}</div> : null}
                  </Td>
                  <Td className="font-mono text-[12px]">{s.country_code || "—"}</Td>
                  <Td align="right" className="tnum font-semibold text-fg">{fmtMoney(s.price_per_unit, s.currency, locale, 2)}</Td>
                  <Td align="right" className="tnum">{s.moq != null ? fmtInt(s.moq, locale) : "—"}</Td>
                  <Td align="right" className="tnum">{s.lead_time_days} d</Td>
                  <Td align="right" className="tnum">{s.on_time_rate_pct != null ? `${fmtNumber(s.on_time_rate_pct, 1)}%` : "—"}</Td>
                  <Td align="right" className="tnum">{s.defect_rate_pct != null ? `${fmtNumber(s.defect_rate_pct, 2)}%` : "—"}</Td>
                  <Td className="max-w-40 truncate text-[12px] text-muted" title={s.certifications ?? ""}>{s.certifications || "—"}</Td>
                  <Td>
                    <Badge tone={VERIFY_TONE[s.verification_status] ?? "neutral"} dot>
                      {t(`sup.verify.${s.verification_status}` as "sup.verify.demo_sample")}
                    </Badge>
                  </Td>
                  <Td align="right">
                    {isDemo ? (
                      <span className="text-[11px] text-muted">{t("common.readOnlyDemo")}</span>
                    ) : (
                      <div className="flex justify-end gap-1">
                        <Button variant="ghost" size="icon" aria-label={t("common.edit")} title={t("common.edit")} onClick={() => onEdit(s)}>
                          <Pencil className="h-4 w-4" />
                        </Button>
                        <Button variant="dangerGhost" size="icon" aria-label={t("common.delete")} title={t("common.delete")} onClick={() => onDelete(s)}>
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

function SupplierFormModal({
  open, productId, editing, onClose, onSaved,
}: {
  open: boolean;
  productId: number;
  editing: Supplier | null;
  onClose: () => void;
  onSaved: (mode: "create" | "edit") => void;
}) {
  const { t } = useI18n();
  const [draft, setDraft] = useState<SupplierDraft>(EMPTY_DRAFT);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<unknown>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setDraft(editing ? draftFrom(editing) : EMPTY_DRAFT);
    setErrors({});
    setFormError(null);
  }, [open, editing]);

  const set = (k: keyof SupplierDraft, v: string) => setDraft((prev) => ({ ...prev, [k]: v }));

  const submit = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const errs: Record<string, string> = {};
    if (draft.name.trim().length < 1) errs.name = t("sup.err.name");
    const price = Number(draft.price);
    if (!Number.isFinite(price) || price <= 0) errs.price = t("sup.err.price");
    const lead = Number(draft.leadTime);
    if (!Number.isFinite(lead) || lead < 0) errs.leadTime = t("sup.err.leadTime");
    if (draft.verificationStatus === "document_verified" && draft.verifiedSource.trim().length === 0) {
      errs.verifiedSource = t("sup.field.verifiedSource");
    }
    setErrors(errs);
    if (Object.keys(errs).length > 0) return;

    const body: SupplierInput = {
      product_id: productId,
      name: draft.name.trim(),
      country_code: draft.countryCode.trim().toUpperCase() || undefined,
      contact: draft.contact.trim() || undefined,
      price_per_unit: price,
      currency: draft.currency,
      moq: optNum(draft.moq),
      lead_time_days: lead,
      on_time_rate_pct: optNum(draft.onTime),
      defect_rate_pct: optNum(draft.defect),
      certifications: draft.certifications.trim() || undefined,
      verified_source: draft.verifiedSource.trim() || undefined,
      notes: draft.notes.trim() || undefined,
      verification_status: draft.verificationStatus,
    };
    setSaving(true);
    setFormError(null);
    try {
      if (editing) {
        const { product_id: _pid, ...patch } = body;
        void _pid;
        await api.suppliers.update(editing.id, patch);
        onSaved("edit");
      } else {
        await api.suppliers.create(body);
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
      title={editing ? t("sup.edit") : t("sup.add")}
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
          <Field label={t("sup.field.name")} htmlFor="sf-name" required error={errors.name}>
            <Input id="sf-name" value={draft.name} onChange={(e) => set("name", e.target.value)} maxLength={160} aria-invalid={Boolean(errors.name)} />
          </Field>
          <Field label={t("sup.field.country")} htmlFor="sf-country" hint={t("common.optional")}>
            <Input id="sf-country" value={draft.countryCode} onChange={(e) => set("countryCode", e.target.value)} maxLength={3} placeholder="CHN" className="font-mono uppercase" />
          </Field>
          <Field label={t("sup.field.price")} htmlFor="sf-price" required error={errors.price}>
            <Input id="sf-price" type="number" step="0.01" min="0" value={draft.price} onChange={(e) => set("price", e.target.value)} className="tnum" aria-invalid={Boolean(errors.price)} />
          </Field>
          <Field label={t("sup.field.currency")} htmlFor="sf-currency">
            <Select id="sf-currency" value={draft.currency} onChange={(e) => set("currency", e.target.value)}>
              {CURRENCIES.map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </Select>
          </Field>
          <Field label={t("sup.field.moq")} htmlFor="sf-moq" hint={t("common.optional")}>
            <Input id="sf-moq" type="number" step="1" min="0" value={draft.moq} onChange={(e) => set("moq", e.target.value)} className="tnum" />
          </Field>
          <Field label={t("sup.field.leadTime")} htmlFor="sf-lead" required error={errors.leadTime}>
            <Input id="sf-lead" type="number" step="1" min="0" value={draft.leadTime} onChange={(e) => set("leadTime", e.target.value)} className="tnum" aria-invalid={Boolean(errors.leadTime)} />
          </Field>
          <Field label={t("sup.field.onTime")} htmlFor="sf-ontime" hint={t("common.optional")}>
            <Input id="sf-ontime" type="number" step="0.1" min="0" max="100" value={draft.onTime} onChange={(e) => set("onTime", e.target.value)} className="tnum" />
          </Field>
          <Field label={t("sup.field.defect")} htmlFor="sf-defect" hint={t("common.optional")}>
            <Input id="sf-defect" type="number" step="0.01" min="0" max="100" value={draft.defect} onChange={(e) => set("defect", e.target.value)} className="tnum" />
          </Field>
          <Field label={t("sup.field.contact")} htmlFor="sf-contact" hint={t("common.optional")}>
            <Input id="sf-contact" value={draft.contact} onChange={(e) => set("contact", e.target.value)} maxLength={160} />
          </Field>
          <Field label={t("sup.field.certs")} htmlFor="sf-certs" hint={t("common.optional")}>
            <Input id="sf-certs" value={draft.certifications} onChange={(e) => set("certifications", e.target.value)} placeholder="ISO 9001, CE, RoHS" maxLength={240} />
          </Field>
          <Field label={t("sup.field.status")} htmlFor="sf-status" hint={t("sup.statusHint")}>
            <Select id="sf-status" value={draft.verificationStatus} onChange={(e) => set("verificationStatus", e.target.value as SupplierDraft["verificationStatus"])}>
              <option value="user_provided">{t("sup.verify.user_provided")}</option>
              <option value="document_verified">{t("sup.verify.document_verified")}</option>
            </Select>
          </Field>
          <Field label={t("sup.field.verifiedSource")} htmlFor="sf-vsrc" hint={t("common.optional")} error={errors.verifiedSource}>
            <Input id="sf-vsrc" value={draft.verifiedSource} onChange={(e) => set("verifiedSource", e.target.value)} placeholder="https://… or document reference" maxLength={300} aria-invalid={Boolean(errors.verifiedSource)} />
          </Field>
        </div>
        <Field label={t("sup.field.notes")} htmlFor="sf-notes" hint={t("common.optional")}>
          <Textarea id="sf-notes" rows={2} value={draft.notes} onChange={(e) => set("notes", e.target.value)} maxLength={500} />
        </Field>
      </form>
    </Modal>
  );
}

/* ------------------------------ Evaluation view ------------------------------ */

function EvaluationView({ data, t, locale }: { data: SupplierEvaluation; t: TFunc; locale: "en" | "zh" }) {
  const tokens = useChartTokens();
  const w = data.weights;

  const chartOption = useMemo<EChartsOption>(() => {
    const rows = [...data.results].sort((a, b) => b.total_score - a.total_score);
    const colors = [tokens.palette[0], tokens.palette[1], tokens.palette[3], tokens.palette[4]];
    return {
      backgroundColor: "transparent",
      legend: { top: 0, right: 0, itemWidth: 10, itemHeight: 8, icon: "roundRect", textStyle: { color: tokens.muted, fontSize: 11 } },
      grid: { left: 8, right: 28, top: 36, bottom: 6, containLabel: true },
      tooltip: {
        trigger: "axis",
        axisPointer: { type: "shadow", shadowStyle: { color: tokens.dark ? "rgba(255,255,255,0.04)" : "rgba(10,22,40,0.04)" } },
        ...tooltipStyle(tokens),
        formatter: (params: unknown) => {
          const arr = params as { dataIndex?: number }[];
          const r = rows[arr?.[0]?.dataIndex ?? -1];
          if (!r) return "";
          const out = [`<div style="font-weight:600;margin-bottom:3px">${escapeHtml(r.name)} — ${fmtScore(r.total_score)} / 100 (${r.grade})</div>`];
          for (const k of COMP_KEYS) {
            const c = r.components[k];
            if (!c) continue;
            out.push(`<div>${escapeHtml(t(`sup.weights.${k}` as "sup.weights.price"))}: ${fmtScore(c.normalized)} × ${(c.weight * 100).toFixed(0)}% = <b>+${fmtNumber(c.contribution, 1)}</b></div>`);
          }
          return out.join("");
        },
      },
      xAxis: { type: "value", max: 100, splitLine: { lineStyle: { color: tokens.split } }, axisLabel: { color: tokens.muted, fontSize: 10.5 } },
      yAxis: {
        type: "category",
        inverse: true,
        data: rows.map((r) => r.name),
        axisLine: { lineStyle: { color: tokens.axis } },
        axisTick: { show: false },
        axisLabel: { color: tokens.muted, fontSize: 11.5, width: 130, overflow: "truncate" },
      },
      series: COMP_KEYS.map((k, i) => ({
        name: t(`sup.weights.${k}` as "sup.weights.price"),
        type: "bar" as const,
        stack: "score",
        barMaxWidth: 26,
        itemStyle: { color: colors[i % colors.length] },
        emphasis: { focus: "series" as const },
        data: rows.map((r) => Math.round((r.components[k]?.contribution ?? 0) * 10) / 10),
      })),
    };
  }, [data.results, tokens, t]);

  return (
    <>
      <Card className="p-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-lg font-semibold tracking-tight text-fg">{locale === "zh" ? data.product.name_zh : data.product.name_en}</h2>
              <Badge tone="neutral">HS {data.product.hs_code}</Badge>
              <Badge tone={data.results.length ? "blue" : "amber"}>{data.results.length}</Badge>
            </div>
            <p className="mt-1 text-xs text-muted">
              {t("sup.resultFor", {
                price: (w.price * 100).toFixed(0),
                delivery: (w.delivery * 100).toFixed(0),
                reliability: (w.reliability * 100).toFixed(0),
                quality: (w.quality * 100).toFixed(0),
              })}
            </p>
          </div>
          <span className="text-xs text-muted">{fmtDateTime(data.generated_at, locale)}</span>
        </div>

        {data.results.length === 0 ? (
          <Alert tone="info" className="mt-4">{data.disclaimer}</Alert>
        ) : (
          <div className="mt-4 overflow-x-auto rounded-lg border border-border">
            <TableWrap>
              <thead>
                <tr>
                  <Th className="w-14">{t("sup.col.rank")}</Th>
                  <Th>{t("sup.col.name")}</Th>
                  <Th className="min-w-40">{t("sup.col.score")}</Th>
                  <Th align="center">{t("sup.col.grade")}</Th>
                  <Th>{t("sup.col.status")}</Th>
                  <Th>{t("sup.col.flags")}</Th>
                </tr>
              </thead>
              <tbody>
                {data.results.map((r) => (
                  <tr key={r.supplier_id} className={cn("transition-colors hover:bg-surface-2", r.rank === 1 && "bg-primary-soft/30")}>
                    <Td>
                      <span className={cn("tnum inline-flex h-7 w-7 items-center justify-center rounded-lg text-xs font-bold", r.rank === 1 ? "bg-primary text-white" : "bg-surface-3 text-fg-2")}>{r.rank}</span>
                    </Td>
                    <Td>
                      <div className="font-semibold text-fg">{r.name}</div>
                      {r.country_code ? <div className="mt-0.5 font-mono text-[11px] text-muted">{r.country_code}</div> : null}
                    </Td>
                    <Td>
                      <div className="flex items-center gap-2.5">
                        <span className="tnum w-12 text-[15px] font-semibold text-fg">{fmtScore(r.total_score)}</span>
                        <ScoreBar value={r.total_score} tone={r.total_score >= 80 ? "green" : r.total_score >= 65 ? "blue" : r.total_score >= 50 ? "amber" : "red"} className="min-w-16 flex-1" />
                      </div>
                    </Td>
                    <Td align="center"><GradeBadge grade={r.grade as Grade} /></Td>
                    <Td>
                      <Badge tone={VERIFY_TONE[r.verification_status] ?? "neutral"} dot>
                        {t(`sup.verify.${r.verification_status}` as "sup.verify.demo_sample")}
                      </Badge>
                    </Td>
                    <Td>
                      {r.flags.length === 0 ? (
                        <span className="text-xs text-muted">—</span>
                      ) : (
                        <div className="flex flex-wrap gap-1">
                          {r.flags.map((f) => (
                            <Badge key={f} tone={f === "demo_sample" ? "amber" : f === "unverified_supplier" ? "violet" : "neutral"}>
                              {flagLabel(f, t)}
                            </Badge>
                          ))}
                        </div>
                      )}
                    </Td>
                  </tr>
                ))}
              </tbody>
            </TableWrap>
          </div>
        )}
      </Card>

      {data.results.length > 0 ? (
        <>
          <Card className="p-5">
            <CardHeader title={t("sup.chart.title")} subtitle={t("sup.resultFor", {
              price: (w.price * 100).toFixed(0),
              delivery: (w.delivery * 100).toFixed(0),
              reliability: (w.reliability * 100).toFixed(0),
              quality: (w.quality * 100).toFixed(0),
            })} icon={<BarChart3 className="h-4.5 w-4.5" />} />
            <div className="mt-3">
              <EChart option={chartOption} height={Math.max(240, data.results.length * 44 + 80)} ariaLabel={t("sup.chart.title")} />
            </div>
          </Card>

          <div className="grid gap-5 xl:grid-cols-2">
            {[...data.results]
              .sort((a, b) => a.rank - b.rank)
              .map((r) => (
                <SupplierBreakdown key={r.supplier_id} r={r} t={t} />
              ))}
          </div>
        </>
      ) : null}

      <div className="grid gap-5 lg:grid-cols-2">
        <Card className="overflow-hidden">
          <div className="p-5 pb-4">
            <CardHeader title={t("sup.evidence")} icon={<ShieldCheck className="h-4.5 w-4.5" />} />
          </div>
          {data.evidence.length === 0 ? (
            <EmptyState icon={<ShieldCheck className="h-5 w-5" />} title={t("common.empty")} />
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
                {data.evidence.map((ev, i) => (
                  <tr key={i}>
                    <Td>{ev.label}</Td>
                    <Td align="right" className="tnum font-semibold text-fg">{ev.value}</Td>
                    <Td className="text-[12px] text-muted">{ev.source}</Td>
                  </tr>
                ))}
              </tbody>
            </TableWrap>
          )}
        </Card>

        <Card className="p-5">
          <CardHeader title={t("sup.assumptions")} icon={<AlertTriangle className="h-4.5 w-4.5" />} />
          <ul className="mt-3 space-y-2">
            {data.assumptions.map((a, i) => (
              <li key={i} className="flex gap-2.5 text-[13px] leading-6 text-fg-2">
                <span className="mt-2 h-1 w-1 shrink-0 rounded-full bg-primary" aria-hidden />
                <span>{a}</span>
              </li>
            ))}
          </ul>
          <div className="mt-4 rounded-lg border border-warn/30 bg-warn-soft px-3.5 py-2.5 text-[12.5px] leading-5 text-fg-2">
            <span className="font-semibold text-warn">{t("common.disclaimer")}:</span> {data.disclaimer}
          </div>
          {data.sources.length > 0 ? (
            <div className="mt-4">
              <div className="mb-1.5 text-xs font-semibold tracking-wide text-muted uppercase">{t("common.sources")}</div>
              <SourceList sources={data.sources} />
            </div>
          ) : null}
        </Card>
      </div>
    </>
  );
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

function SupplierBreakdown({ r, t }: { r: SupplierEvaluationResult; t: TFunc }) {
  return (
    <Card className="p-5">
      <CardHeader
        title={
          <span className="flex flex-wrap items-center gap-2">
            <span className="tnum text-muted">#{r.rank}</span> {r.name}
            <GradeBadge grade={r.grade} />
          </span>
        }
        subtitle={`${fmtScore(r.total_score)} / 100${r.country_code ? ` · ${r.country_code}` : ""}`}
      />
      <div className="mt-3 space-y-3">
        {COMP_KEYS.map((k) => {
          const c = r.components[k];
          if (!c) return null;
          const raw = c.raw == null ? "—" : k === "price" && c.raw_usd != null ? `${fmtNumber(c.raw_usd, 4)} USD (${fmtNumber(c.raw, 2)} ${c.unit})` : `${fmtNumber(c.raw, 2)}${c.unit ? ` ${c.unit}` : ""}`;
          return (
            <div key={k}>
              <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5 text-xs">
                <span className="font-semibold text-fg-2">
                  {t(`sup.weights.${k}` as "sup.weights.price")}
                  {c.missing_data ? <Badge tone="amber" className="ml-1.5">!</Badge> : null}
                </span>
                <span className="tnum text-muted">
                  {fmtScore(c.normalized)} × {(c.weight * 100).toFixed(0)}% = <span className="font-semibold text-fg">+{fmtNumber(c.contribution, 1)}</span>
                </span>
              </div>
              <ScoreBar value={c.normalized} tone={c.missing_data ? "amber" : k === "price" ? "blue" : k === "delivery" ? "teal" : k === "reliability" ? "violet" : "green"} className="mt-1" />
              <div className="mt-1 text-[11.5px] leading-5 text-muted">
                {t("sup.detail.raw")}: <span className="tnum text-fg-2">{raw}</span> — {c.explanation}
              </div>
            </div>
          );
        })}
      </div>
    </Card>
  );
}
