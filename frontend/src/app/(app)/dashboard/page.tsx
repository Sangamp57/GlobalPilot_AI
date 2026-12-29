"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import {
  Activity, ArrowRight, Bot, CalendarRange, FileText, FolderPlus, Globe, Layers, Package, Plus, Trash2, TrendingUp, X,
} from "lucide-react";
import type { EChartsOption } from "echarts";
import { EChart, escapeHtml, tooltipStyle, useChartTokens } from "@/components/charts/EChart";
import { WorldMap, type MapDatum } from "@/components/charts/WorldMap";
import { useAuth, useI18n } from "@/components/providers";
import {
  Alert, Badge, Button, Card, CardHeader, ConfirmDialog, EmptyState, ErrorState, Field, Input, LoadingBlock, Modal, ScoreBar,
  Select, StatCard, TableWrap, Td, Textarea, Th, buttonClass,
} from "@/components/ui";
import { api, describeError } from "@/lib/api";
import { useApi } from "@/lib/hooks";
import { fmtAxisUsd, fmtDate, fmtDateTime, fmtDuration, fmtInt, fmtPct, fmtScore, fmtUsd, pickName } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { AgentExecution, DashboardOverview, MarketMapPoint, Project, ReportSummary, TopProduct } from "@/lib/types";

export default function DashboardPage() {
  const { t, locale } = useI18n();
  const overview = useApi((signal) => api.dashboard.overview(signal), []);
  const data = overview.data;

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-fg sm:text-[28px] sm:leading-9">{t("dash.title")}</h1>
          <p className="mt-1.5 max-w-3xl text-sm leading-6 text-muted">{t("dash.subtitle")}</p>
        </div>
        {data?.data_sources_updated_at ? (
          <Badge tone="neutral" dot className="self-start md:self-auto">
            {t("dash.updated", { when: fmtDateTime(data.data_sources_updated_at, locale) })}
          </Badge>
        ) : null}
      </div>

      {overview.loading && !data ? <DashboardSkeleton /> : null}
      {overview.error && !data ? <ErrorState error={overview.error} onRetry={overview.reload} /> : null}
      {data ? <DashboardContent data={data} /> : null}

      <WorkspaceSection />
    </div>
  );
}

function DashboardSkeleton() {
  return (
    <div className="space-y-5" role="status" aria-live="polite">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
        {Array.from({ length: 6 }).map((_, i) => (
          <Card key={i} className="space-y-3 p-5">
            <div className="skeleton h-3 w-20" />
            <div className="skeleton h-7 w-24" />
            <div className="skeleton h-3 w-16" />
          </Card>
        ))}
      </div>
      <div className="grid gap-5 xl:grid-cols-3">
        <Card className="space-y-3 p-5 xl:col-span-2">
          <div className="skeleton h-4 w-40" />
          <div className="skeleton h-[400px] w-full rounded-lg" />
        </Card>
        <Card className="space-y-3 p-5">
          <div className="skeleton h-4 w-32" />
          {Array.from({ length: 5 }).map((_, i) => (
            <div key={i} className="skeleton h-12 w-full" />
          ))}
        </Card>
      </div>
      <span className="sr-only">Loading…</span>
    </div>
  );
}

function DashboardContent({ data }: { data: DashboardOverview }) {
  const { t, locale } = useI18n();
  const { kpis } = data;
  const [selectedCode, setSelectedCode] = useState<string | null>(null);

  const mapData: MapDatum[] = useMemo(
    () =>
      data.market_map.map((m) => ({
        code: m.code,
        name: pickName(locale, m.name_en, m.name_zh),
        value: m.opportunity_score,
        importsUsd: m.latest_imports_usd,
        yoyPct: m.yoy_growth_pct,
        note: m.latest_year ? `${t("common.year")}: ${m.latest_year}` : undefined,
      })),
    [data.market_map, locale, t],
  );

  const ranked = useMemo(
    () =>
      [...data.market_map]
        .filter((m) => m.opportunity_score != null)
        .sort((a, b) => (b.opportunity_score ?? 0) - (a.opportunity_score ?? 0)),
    [data.market_map],
  );
  const selected: MarketMapPoint | undefined = selectedCode ? data.market_map.find((m) => m.code === selectedCode) : undefined;

  const yearRange = kpis.year_min != null && kpis.year_max != null ? t("dash.kpi.range", { from: kpis.year_min, to: kpis.year_max }) : "—";

  return (
    <div className="space-y-5">
      {/* KPI cards */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
        <StatCard label={t("dash.kpi.markets")} value={fmtInt(kpis.markets, locale)} icon={<Globe className="h-4.5 w-4.5" />} tone="blue" />
        <StatCard label={t("dash.kpi.products")} value={fmtInt(kpis.products, locale)} icon={<Package className="h-4.5 w-4.5" />} tone="teal" />
        <StatCard label={t("dash.kpi.observations")} value={fmtInt(kpis.trade_observations, locale)} icon={<Layers className="h-4.5 w-4.5" />} tone="violet" />
        <StatCard label={t("dash.kpi.yearRange")} value={yearRange} icon={<CalendarRange className="h-4.5 w-4.5" />} tone="neutral" />
        <StatCard label={t("dash.kpi.reports")} value={fmtInt(kpis.reports_generated, locale)} icon={<FileText className="h-4.5 w-4.5" />} tone="amber" />
        <StatCard label={t("dash.kpi.agents")} value={fmtInt(kpis.agents_available, locale)} icon={<Bot className="h-4.5 w-4.5" />} tone="blue" />
      </div>

      {/* Map + market detail */}
      <div className="grid gap-5 xl:grid-cols-3">
        <Card className="p-5 xl:col-span-2">
          <CardHeader title={t("dash.map.title")} subtitle={t("dash.map.subtitle")} icon={<Globe className="h-4.5 w-4.5" />} />
          <div className="mt-3">
            {data.market_map.length === 0 ? (
              <EmptyState icon={<Globe className="h-5 w-5" />} title={t("dash.map.noData")} />
            ) : (
              <>
                <WorldMap data={mapData} height={430} selectedCode={selectedCode} onSelect={(code) => setSelectedCode(code)} />
                <div className="mt-2 flex items-center justify-between text-[11.5px] text-muted">
                  <span>{t("dash.map.legend")}: 0 — 100</span>
                  <span>Natural Earth · UN Comtrade · World Bank</span>
                </div>
              </>
            )}
          </div>
        </Card>

        <Card className="flex flex-col p-5">
          {selected ? (
            <>
              <CardHeader
                title={
                  <span className="flex flex-wrap items-center gap-2">
                    {pickName(locale, selected.name_en, selected.name_zh)}
                    <Badge tone="neutral">{selected.code}</Badge>
                  </span>
                }
                subtitle={selected.region}
                action={
                  <button type="button" onClick={() => setSelectedCode(null)} aria-label={t("dash.map.clear")} className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg text-muted hover:bg-surface-3 hover:text-fg">
                    <X className="h-4 w-4" />
                  </button>
                }
              />
              <div className="mt-4 grid grid-cols-2 gap-3">
                <MetricTile label={t("dash.map.score")} value={selected.opportunity_score != null ? `${fmtScore(selected.opportunity_score)}` : "—"} suffix="/ 100" accent />
                <MetricTile label={t("dash.map.imports")} value={selected.latest_imports_usd != null ? fmtUsd(selected.latest_imports_usd) : "—"} hint={selected.latest_year ? `${selected.latest_year}` : undefined} />
                <MetricTile label={t("dash.map.yoy")} value={fmtPct(selected.yoy_growth_pct, 1, true)} tone={selected.yoy_growth_pct != null ? (selected.yoy_growth_pct >= 0 ? "pos" : "neg") : undefined} />
                <MetricTile label={t("dash.map.macro")} value={fmtPct(selected.macro_growth_pct, 1, true)} tone={selected.macro_growth_pct != null ? (selected.macro_growth_pct >= 0 ? "pos" : "neg") : undefined} />
              </div>
              <div className="mt-4">
                <div className="mb-1.5 text-xs font-medium text-muted">{t("dash.map.legend")}</div>
                <ScoreBar value={selected.opportunity_score} showValue />
              </div>
              <div className="mt-auto pt-4">
                <Link href="/markets" className={buttonClass("secondary", "sm", "w-full")}>
                  {t("dash.detail.openMarkets")} <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </div>
            </>
          ) : (
            <>
              <CardHeader title={t("dash.rank.title")} subtitle={t("dash.rank.hint")} icon={<Activity className="h-4.5 w-4.5" />} />
              {ranked.length === 0 ? (
                <EmptyState icon={<Globe className="h-5 w-5" />} title={t("dash.map.noData")} className="py-8" />
              ) : (
                <ol className="mt-3 -mx-2 flex-1 space-y-1 overflow-y-auto">
                  {ranked.slice(0, 9).map((m, i) => (
                    <li key={m.code}>
                      <button
                        type="button"
                        onClick={() => setSelectedCode(m.code)}
                        className="flex w-full cursor-pointer items-center gap-3 rounded-lg px-2 py-2 text-left transition-colors hover:bg-surface-2"
                      >
                        <span className="tnum w-5 shrink-0 text-xs font-semibold text-muted">{i + 1}</span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-[13px] font-medium text-fg">{pickName(locale, m.name_en, m.name_zh)}</span>
                          <span className="block truncate text-[11.5px] text-muted">{m.region}</span>
                        </span>
                        <span className="tnum w-10 shrink-0 text-right text-[13px] font-semibold text-fg">{fmtScore(m.opportunity_score)}</span>
                        <ScoreBar value={m.opportunity_score} className="hidden w-20 shrink-0 sm:flex" />
                      </button>
                    </li>
                  ))}
                </ol>
              )}
            </>
          )}
        </Card>
      </div>

      {/* Trend + activity */}
      <div className="grid gap-5 xl:grid-cols-3">
        <DemandTrendCard data={data} />
        <AgentFeed runs={data.recent_agent_runs} />
      </div>

      {/* Top products */}
      <TopProductsCard products={data.top_products} />
    </div>
  );
}

function MetricTile({ label, value, suffix, hint, tone, accent }: { label: string; value: string; suffix?: string; hint?: string; tone?: "pos" | "neg"; accent?: boolean }) {
  return (
    <div className="rounded-lg border border-border bg-surface-2 px-3 py-2.5">
      <div className="text-[11px] font-medium tracking-wide text-muted uppercase">{label}</div>
      <div className={cn("tnum mt-1 text-lg leading-7 font-semibold", accent ? "text-primary" : tone === "pos" ? "text-success" : tone === "neg" ? "text-danger" : "text-fg")}>
        {value}
        {suffix ? <span className="ml-1 text-xs font-medium text-muted">{suffix}</span> : null}
      </div>
      {hint ? <div className="text-[11px] text-muted">{hint}</div> : null}
    </div>
  );
}

function DemandTrendCard({ data }: { data: DashboardOverview }) {
  const { t, locale } = useI18n();
  const tokens = useChartTokens();
  const option = useMemo<EChartsOption>(() => {
    const trends = data.demand_trends;
    return {
      backgroundColor: "transparent",
      grid: { left: 8, right: 12, top: 18, bottom: 6, containLabel: true },
      tooltip: {
        trigger: "axis",
        axisPointer: { type: "shadow", shadowStyle: { color: tokens.dark ? "rgba(255,255,255,0.04)" : "rgba(10,22,40,0.04)" } },
        ...tooltipStyle(tokens),
        formatter: (params: unknown) => {
          const arr = params as { value?: number; name?: string }[];
          const p = arr?.[0];
          if (!p) return "";
          return `<div style="font-weight:600;margin-bottom:2px">${escapeHtml(p.name)}</div><div>${escapeHtml(t("dash.top.imports"))}: <b>${escapeHtml(fmtUsd(p.value, locale, 3))}</b></div>`;
        },
      },
      xAxis: {
        type: "category",
        data: trends.map((d) => String(d.year)),
        axisLine: { lineStyle: { color: tokens.axis } },
        axisTick: { show: false },
        axisLabel: { color: tokens.muted, fontSize: 11 },
      },
      yAxis: {
        type: "value",
        splitLine: { lineStyle: { color: tokens.split } },
        axisLabel: { color: tokens.muted, fontSize: 11, formatter: (v: number) => fmtAxisUsd(v) },
      },
      series: [
        {
          type: "bar",
          name: t("dash.top.imports"),
          data: trends.map((d) => d.total_imports_usd),
          barMaxWidth: 34,
          itemStyle: { color: tokens.palette[0], borderRadius: [5, 5, 0, 0] },
          emphasis: { itemStyle: { color: tokens.palette[1] } },
        },
      ],
    };
  }, [data.demand_trends, tokens, t, locale]);

  return (
    <Card className="p-5 xl:col-span-2">
      <CardHeader title={t("dash.trend.title")} subtitle={t("dash.trend.subtitle")} icon={<TrendingUp className="h-4.5 w-4.5" />} />
      <div className="mt-3">
        {data.demand_trends.length === 0 ? (
          <EmptyState icon={<TrendingUp className="h-5 w-5" />} title={t("dash.trend.empty")} />
        ) : (
          <EChart option={option} height={290} ariaLabel={t("dash.trend.title")} />
        )}
      </div>
    </Card>
  );
}

function statusTone(status: string): "green" | "red" | "neutral" {
  if (status === "completed") return "green";
  if (status === "failed") return "red";
  return "neutral";
}

function AgentFeed({ runs }: { runs: AgentExecution[] }) {
  const { t, locale } = useI18n();
  const statusLabel = (s: string) => (s === "completed" ? t("agentStatus.completed") : s === "failed" ? t("agentStatus.failed") : t("agentStatus.skipped"));
  return (
    <Card className="flex flex-col p-5">
      <CardHeader title={t("dash.feed.title")} subtitle={t("dash.feed.subtitle")} icon={<Activity className="h-4.5 w-4.5" />} />
      {runs.length === 0 ? (
        <EmptyState icon={<Bot className="h-5 w-5" />} title={t("dash.feed.empty")} className="py-8" />
      ) : (
        <ul className="mt-3 max-h-[330px] space-y-1 overflow-y-auto pr-1">
          {runs.map((run) => (
            <li key={run.id} className="rounded-lg px-2 py-2.5 transition-colors hover:bg-surface-2">
              <div className="flex items-center justify-between gap-2">
                <span className="truncate text-[13px] font-semibold text-fg">{run.agent_name}</span>
                <Badge tone={statusTone(run.status)} dot>{statusLabel(run.status)}</Badge>
              </div>
              <p className="mt-1 line-clamp-2 text-xs leading-5 text-muted">{run.summary || run.error || "—"}</p>
              <div className="tnum mt-1.5 flex items-center gap-3 text-[11px] text-muted">
                <span>{fmtDuration(run.duration_ms)}</span>
                <span>{fmtDateTime(run.created_at, locale)}</span>
              </div>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

function TopProductsCard({ products }: { products: TopProduct[] }) {
  const { t, locale } = useI18n();
  return (
    <Card className="overflow-hidden">
      <div className="p-5 pb-4">
        <CardHeader title={t("dash.top.title")} subtitle={t("dash.top.subtitle")} icon={<Package className="h-4.5 w-4.5" />} />
      </div>
      {products.length === 0 ? (
        <EmptyState icon={<Package className="h-5 w-5" />} title={t("dash.top.empty")} />
      ) : (
        <TableWrap>
          <thead>
            <tr>
              <Th className="w-12">{t("dash.top.rank")}</Th>
              <Th>{t("dash.top.product")}</Th>
              <Th align="right">{t("dash.top.imports")}</Th>
              <Th align="right">{t("dash.top.cagr")}</Th>
              <Th align="right">{t("dash.top.yoy")}</Th>
              <Th className="min-w-40">{t("dash.top.score")}</Th>
              <Th>{t("dash.top.bestMarket")}</Th>
              <Th align="right">{t("common.actions")}</Th>
            </tr>
          </thead>
          <tbody>
            {products.map((p, i) => (
              <tr key={p.product_id} className="transition-colors hover:bg-surface-2">
                <Td className="tnum font-semibold text-muted">{i + 1}</Td>
                <Td>
                  <div className="text-[13.5px] font-semibold text-fg">{pickName(locale, p.name_en, p.name_zh)}</div>
                  <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11.5px] text-muted">
                    <span className="font-mono">HS {p.hs_code}</span>
                    <span>·</span>
                    <span>{p.category}</span>
                  </div>
                </Td>
                <Td align="right" className="tnum font-semibold text-fg">{fmtUsd(p.total_imports_usd)}</Td>
                <Td align="right" className={cn("tnum font-medium", p.cagr_pct != null && (p.cagr_pct >= 0 ? "text-success" : "text-danger"))}>{fmtPct(p.cagr_pct, 1, true)}</Td>
                <Td align="right" className={cn("tnum font-medium", p.yoy_growth_pct != null && (p.yoy_growth_pct >= 0 ? "text-success" : "text-danger"))}>{fmtPct(p.yoy_growth_pct, 1, true)}</Td>
                <Td>
                  <ScoreBar value={p.opportunity_score} showValue />
                </Td>
                <Td>
                  {p.top_market_name ? (
                    <span className="text-[13px] text-fg-2">
                      {p.top_market_name}
                      {p.top_market_code ? <span className="ml-1 font-mono text-[11px] text-muted">{p.top_market_code}</span> : null}
                    </span>
                  ) : (
                    "—"
                  )}
                </Td>
                <Td align="right">
                  <div className="flex justify-end gap-1.5">
                    <Link href={`/markets?product=${p.product_id}`} className={buttonClass("secondary", "sm")}>
                      <Globe className="h-3.5 w-3.5" /> {t("nav.markets")}
                    </Link>
                    <Link href={`/forecast?product=${p.product_id}&market=${encodeURIComponent(p.top_market_code ?? "")}`} className={buttonClass("ghost", "sm")}>
                      <TrendingUp className="h-3.5 w-3.5" /> {t("nav.forecast")}
                    </Link>
                  </div>
                </Td>
              </tr>
            ))}
          </tbody>
        </TableWrap>
      )}
      <div className="flex justify-end border-t border-border px-4 py-3">
        <Link href="/products" className={buttonClass("ghost", "sm")}>
          {t("common.viewAll")} <ArrowRight className="h-3.5 w-3.5" />
        </Link>
      </div>
    </Card>
  );
}

/* ------------------------------ Workspace (auth) ------------------------------ */

function WorkspaceSection() {
  const { t } = useI18n();
  const { isAuthenticated, initializing } = useAuth();

  if (initializing) {
    return (
      <Card>
        <LoadingBlock label={t("common.loading")} rows={2} />
      </Card>
    );
  }

  if (!isAuthenticated) {
    return (
      <Card className="flex flex-col items-start justify-between gap-4 p-6 sm:flex-row sm:items-center">
        <div>
          <h3 className="text-[15px] font-semibold text-fg">{t("dash.workspace.guestTitle")}</h3>
          <p className="mt-1 max-w-2xl text-[13px] leading-6 text-muted">{t("dash.workspace.guestDesc")}</p>
        </div>
        <Link href="/login?next=%2Fdashboard" className={buttonClass("primary", "md")}>
          {t("dash.workspace.signInCta")} <ArrowRight className="h-4 w-4" />
        </Link>
      </Card>
    );
  }

  return <Workspace />;
}

function Workspace() {
  const { t, locale } = useI18n();
  const projects = useApi((signal) => api.projects.list(signal), []);
  const reports = useApi((signal) => api.reports.list(signal), []);
  const [createOpen, setCreateOpen] = useState(false);
  const [deleteProject, setDeleteProject] = useState<Project | null>(null);
  const [deleteReport, setDeleteReport] = useState<ReportSummary | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [actionError, setActionError] = useState<unknown>(null);

  const confirmDeleteProject = async () => {
    if (!deleteProject) return;
    setBusy(true);
    setActionError(null);
    try {
      await api.projects.remove(deleteProject.id);
      setNotice(t("dash.workspace.deleted"));
      setDeleteProject(null);
      projects.reload();
    } catch (err) {
      setActionError(err);
      setDeleteProject(null);
    } finally {
      setBusy(false);
    }
  };

  const confirmDeleteReport = async () => {
    if (!deleteReport) return;
    setBusy(true);
    setActionError(null);
    try {
      await api.reports.remove(deleteReport.id);
      setNotice(t("dash.workspace.reportDeleted"));
      setDeleteReport(null);
      reports.reload();
    } catch (err) {
      setActionError(err);
      setDeleteReport(null);
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="space-y-4">
      <div>
        <h2 className="text-lg font-semibold tracking-tight text-fg">{t("dash.workspace.title")}</h2>
        <p className="mt-0.5 text-[13px] text-muted">{t("dash.workspace.subtitle")}</p>
      </div>

      {notice ? <Alert tone="success" className="items-center">{notice}</Alert> : null}
      {actionError ? <Alert tone="danger">{describeError(actionError)}</Alert> : null}

      <div className="grid gap-5 lg:grid-cols-2">
        {/* Projects */}
        <Card className="flex flex-col p-5">
          <CardHeader
            title={t("dash.workspace.projects")}
            icon={<FolderPlus className="h-4.5 w-4.5" />}
            action={
              <Button size="sm" onClick={() => setCreateOpen(true)}>
                <Plus className="h-3.5 w-3.5" /> {t("dash.workspace.newProject")}
              </Button>
            }
          />
          <div className="mt-3">
            {projects.loading && !projects.data ? (
              <LoadingBlock rows={2} label={t("common.loading")} />
            ) : projects.error ? (
              <ErrorState error={projects.error} onRetry={projects.reload} compact />
            ) : !projects.data || projects.data.length === 0 ? (
              <EmptyState icon={<FolderPlus className="h-5 w-5" />} title={t("dash.workspace.noProjects")} className="py-8" />
            ) : (
              <ul className="divide-y divide-border">
                {projects.data.map((p) => (
                  <li key={p.id} className="flex items-start justify-between gap-3 py-3">
                    <div className="min-w-0">
                      <div className="truncate text-[13.5px] font-semibold text-fg">{p.name}</div>
                      {p.description ? <p className="mt-0.5 line-clamp-2 text-xs leading-5 text-muted">{p.description}</p> : null}
                      <div className="mt-1 flex flex-wrap gap-1.5">
                        {p.product_id ? <Badge tone="blue">{t("common.product")} #{p.product_id}</Badge> : null}
                        {p.market_code ? <Badge tone="teal">{p.market_code}</Badge> : null}
                        <span className="text-[11px] text-muted">{fmtDate(p.created_at, locale)}</span>
                      </div>
                    </div>
                    <Button variant="dangerGhost" size="icon" aria-label={t("dash.workspace.deleteProject")} title={t("dash.workspace.deleteProject")} onClick={() => setDeleteProject(p)}>
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </Card>

        {/* Reports */}
        <Card className="flex flex-col p-5">
          <CardHeader
            title={t("dash.workspace.reports")}
            icon={<FileText className="h-4.5 w-4.5" />}
            action={
              <Link href="/reports" className={buttonClass("secondary", "sm")}>
                {t("dash.workspace.newReport")} <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            }
          />
          <div className="mt-3">
            {reports.loading && !reports.data ? (
              <LoadingBlock rows={2} label={t("common.loading")} />
            ) : reports.error ? (
              <ErrorState error={reports.error} onRetry={reports.reload} compact />
            ) : !reports.data || reports.data.length === 0 ? (
              <EmptyState icon={<FileText className="h-5 w-5" />} title={t("dash.workspace.noReports")} className="py-8" />
            ) : (
              <ul className="divide-y divide-border">
                {reports.data.slice(0, 6).map((r) => (
                  <li key={r.id} className="flex items-start justify-between gap-3 py-3">
                    <div className="min-w-0">
                      <Link href={`/reports?open=${r.id}`} className="block truncate text-[13.5px] font-semibold text-fg hover:text-primary">
                        {r.title}
                      </Link>
                      <div className="mt-0.5 truncate text-xs text-muted">
                        {r.product_name}
                        {r.market_name ? ` · ${r.market_name}` : ""} · {fmtDate(r.created_at, locale)}
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-1">
                      <Badge tone={r.status === "completed" ? "green" : "amber"}>{r.status === "completed" ? t("agentStatus.completed") : r.status}</Badge>
                      <Link href={`/reports?open=${r.id}`} className={buttonClass("ghost", "sm")}>
                        {t("dash.workspace.openReport")}
                      </Link>
                      <Button variant="dangerGhost" size="icon" aria-label={t("common.delete")} onClick={() => setDeleteReport(r)}>
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </Card>
      </div>

      <CreateProjectModal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        onCreated={() => {
          setCreateOpen(false);
          setNotice(t("dash.workspace.created"));
          projects.reload();
        }}
      />

      <ConfirmDialog
        open={Boolean(deleteProject)}
        title={t("dash.workspace.deleteProject")}
        message={deleteProject ? t("dash.workspace.deleteConfirm", { name: deleteProject.name }) : ""}
        confirmLabel={t("common.delete")}
        cancelLabel={t("common.cancel")}
        onConfirm={confirmDeleteProject}
        onCancel={() => setDeleteProject(null)}
        loading={busy}
      />
      <ConfirmDialog
        open={Boolean(deleteReport)}
        title={t("dash.workspace.reports")}
        message={deleteReport ? t("dash.workspace.deleteReport", { name: deleteReport.title }) : ""}
        confirmLabel={t("common.delete")}
        cancelLabel={t("common.cancel")}
        onConfirm={confirmDeleteReport}
        onCancel={() => setDeleteReport(null)}
        loading={busy}
      />
    </section>
  );
}

function CreateProjectModal({ open, onClose, onCreated }: { open: boolean; onClose: () => void; onCreated: () => void }) {
  const { t, locale } = useI18n();
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [productId, setProductId] = useState("");
  const [marketCode, setMarketCode] = useState("");
  const [error, setError] = useState<unknown>(null);
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const products = useApi((signal) => api.products.list({ limit: 100 }, signal), [open], { enabled: open });
  const countries = useApi((signal) => api.countries.list(undefined, signal), [open], { enabled: open });

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (name.trim().length < 2) {
      setFieldError(t("dash.workspace.projectName"));
      return;
    }
    setFieldError(null);
    setSaving(true);
    try {
      await api.projects.create({
        name: name.trim(),
        description: description.trim() || undefined,
        product_id: productId ? Number(productId) : undefined,
        market_code: marketCode || undefined,
      });
      setName("");
      setDescription("");
      setProductId("");
      setMarketCode("");
      onCreated();
    } catch (err) {
      setError(err);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={t("dash.workspace.newProject")}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={saving}>{t("common.cancel")}</Button>
          <Button onClick={submit} loading={saving}>{t("dash.workspace.createProject")}</Button>
        </>
      }
    >
      <form onSubmit={submit} className="space-y-4">
        {error ? <Alert tone="danger">{describeError(error)}</Alert> : null}
        <Field label={t("dash.workspace.projectName")} htmlFor="proj-name" required error={fieldError ?? undefined}>
          <Input id="proj-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="EU smart-home entry study" maxLength={120} />
        </Field>
        <Field label={t("dash.workspace.projectDesc")} htmlFor="proj-desc" hint={t("common.optional")}>
          <Textarea id="proj-desc" value={description} onChange={(e) => setDescription(e.target.value)} rows={3} placeholder="Scope, target segment, key questions…" />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={t("common.product")} htmlFor="proj-product" hint={t("common.optional")}>
            <Select id="proj-product" value={productId} onChange={(e) => setProductId(e.target.value)}>
              <option value="">—</option>
              {(products.data?.items ?? []).map((p) => (
                <option key={p.id} value={p.id}>HS {p.hs_code} · {pickName(locale, p.name_en, p.name_zh)}</option>
              ))}
            </Select>
          </Field>
          <Field label={t("common.market")} htmlFor="proj-market" hint={t("common.optional")}>
            <Select id="proj-market" value={marketCode} onChange={(e) => setMarketCode(e.target.value)}>
              <option value="">—</option>
              {(countries.data ?? []).map((c) => (
                <option key={c.code} value={c.code}>{pickName(locale, c.name_en, c.name_zh)} ({c.code})</option>
              ))}
            </Select>
          </Field>
        </div>
      </form>
    </Modal>
  );
}
