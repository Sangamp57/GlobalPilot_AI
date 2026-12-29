"use client";

import { useEffect, useMemo, useState } from "react";
import {
  Activity, AlertTriangle, Bot, CheckCircle2, Clock, Database, ExternalLink, RefreshCw, RotateCcw, Save, Search, Server, Settings,
  Shield, ShieldCheck, UserCheck, UserX, Users,
} from "lucide-react";
import { AdminGate } from "@/components/guards";
import { useAuth, useI18n } from "@/components/providers";
import {
  Alert, Badge, Button, Card, CardHeader, ConfirmDialog, EmptyState, ErrorState, Field, Input, LoadingBlock, Select, StatCard,
  TableWrap, Tabs, Td, Th, Toggle,
} from "@/components/ui";
import { api, describeError } from "@/lib/api";
import { useApi } from "@/lib/hooks";
import { fmtDateTime, fmtInt, fmtNumber } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { AdminConfig, DataSource, DataSourceRefreshResponse, User } from "@/lib/types";

type TFunc = ReturnType<typeof useI18n>["t"];
type AdminTab = "overview" | "sources" | "users" | "settings";

const SOURCE_TONE: Record<string, "green" | "amber" | "blue" | "red"> = { ready: "green", stale: "amber", running: "blue", error: "red" };
const REFRESHABLE = new Set(["worldbank", "fx", "comtrade"]);

export default function AdminPage() {
  return (
    <AdminGate>
      <AdminInner />
    </AdminGate>
  );
}

function AdminInner() {
  const { t, locale } = useI18n();
  const [tab, setTab] = useState<AdminTab>("overview");

  const stats = useApi((signal) => api.admin.stats(signal), []);
  const sources = useApi((signal) => api.admin.dataSources(signal), []);
  const users = useApi((signal) => api.admin.users(signal), []);
  const config = useApi((signal) => api.admin.config(signal), []);

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-fg sm:text-[28px] sm:leading-9">{t("adm.title")}</h1>
        <p className="mt-1.5 max-w-3xl text-sm leading-6 text-muted">{t("adm.subtitle")}</p>
      </div>

      <Tabs<AdminTab>
        value={tab}
        onChange={setTab}
        tabs={[
          { key: "overview", label: t("adm.tab.overview"), icon: <Activity className="h-3.5 w-3.5" /> },
          { key: "sources", label: t("adm.tab.sources"), icon: <Database className="h-3.5 w-3.5" />, count: sources.data?.length },
          { key: "users", label: t("adm.tab.users"), icon: <Users className="h-3.5 w-3.5" />, count: users.data?.total },
          { key: "settings", label: t("adm.tab.settings"), icon: <Settings className="h-3.5 w-3.5" /> },
        ]}
      />

      {tab === "overview" ? <OverviewTab stats={stats} t={t} locale={locale} onOpenTab={setTab} /> : null}
      {tab === "sources" ? <SourcesTab sources={sources} stats={stats} t={t} locale={locale} /> : null}
      {tab === "users" ? <UsersTab users={users} t={t} locale={locale} /> : null}
      {tab === "settings" ? <SettingsTab config={config} t={t} locale={locale} /> : null}
    </div>
  );
}

/* ============================== Overview ============================== */

function OverviewTab({
  stats, t, locale, onOpenTab,
}: {
  stats: ReturnType<typeof useApi<import("@/lib/types").AdminStats>>;
  t: TFunc;
  locale: string;
  onOpenTab: (tab: AdminTab) => void;
}) {
  if (stats.loading && !stats.data) {
    return (
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {Array.from({ length: 8 }).map((_, i) => (
          <Card key={i} className="space-y-3 p-5"><div className="skeleton h-3 w-20" /><div className="skeleton h-7 w-24" /></Card>
        ))}
      </div>
    );
  }
  if (stats.error) return <ErrorState error={stats.error} onRetry={stats.reload} title={t("common.errorTitle")} compact />;
  if (!stats.data) return null;
  const s = stats.data;

  const primary = [
    { label: t("adm.stats.users"), value: s.users, hint: `${t("adm.stats.active")}: ${fmtInt(s.active_users, locale)} · ${t("adm.stats.admins")}: ${fmtInt(s.admins, locale)}`, tone: "blue" as const, icon: <Users className="h-4.5 w-4.5" /> },
    { label: t("adm.stats.products"), value: s.products, hint: `${t("adm.stats.countries")}: ${fmtInt(s.countries, locale)}`, tone: "teal" as const, icon: <Database className="h-4.5 w-4.5" /> },
    { label: t("adm.stats.trade"), value: s.trade_observations, hint: `${t("adm.stats.indicators")}: ${fmtInt(s.country_indicators, locale)}`, tone: "violet" as const, icon: <Activity className="h-4.5 w-4.5" /> },
    { label: t("adm.stats.reports"), value: s.reports, hint: `${t("adm.stats.executions")}: ${fmtInt(s.agent_executions, locale)}`, tone: "amber" as const, icon: <ShieldCheck className="h-4.5 w-4.5" /> },
  ];
  const secondary: { label: string; value: number; icon: React.ReactNode }[] = [
    { label: t("adm.stats.suppliers"), value: s.suppliers, icon: <Database className="h-4 w-4" /> },
    { label: t("adm.stats.competitors"), value: s.competitors, icon: <Database className="h-4 w-4" /> },
    { label: t("adm.stats.forecasts"), value: s.forecasts, icon: <Activity className="h-4 w-4" /> },
    { label: t("adm.stats.executions"), value: s.agent_executions, icon: <Bot className="h-4 w-4" /> },
    { label: t("adm.stats.indicators"), value: s.country_indicators, icon: <Activity className="h-4 w-4" /> },
    { label: t("adm.stats.sources"), value: s.data_sources, icon: <Server className="h-4 w-4" /> },
  ];

  return (
    <div className="space-y-5">
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {primary.map((c) => (
          <StatCard key={c.label} label={c.label} value={fmtInt(c.value, locale)} hint={c.hint} tone={c.tone} icon={c.icon} />
        ))}
      </div>

      <Card className="p-5">
        <CardHeader title={t("adm.overviewTitle")} subtitle={t("adm.overviewHint")} icon={<Activity className="h-4.5 w-4.5" />} />
        <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {secondary.map((c) => (
            <div key={c.label} className="flex items-center justify-between gap-3 rounded-lg border border-border bg-surface-2 px-3.5 py-3">
              <div className="flex min-w-0 items-center gap-2.5">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-surface-3 text-fg-2">{c.icon}</span>
                <span className="truncate text-[12.5px] font-medium text-fg-2">{c.label}</span>
              </div>
              <span className="tnum text-[16px] font-semibold text-fg">{fmtInt(c.value, locale)}</span>
            </div>
          ))}
        </div>
        <div className="mt-4 flex flex-wrap gap-2">
          <Button variant="secondary" size="sm" onClick={() => onOpenTab("sources")}>
            <Database className="h-3.5 w-3.5" /> {t("adm.tab.sources")}
          </Button>
          <Button variant="secondary" size="sm" onClick={() => onOpenTab("users")}>
            <Users className="h-3.5 w-3.5" /> {t("adm.tab.users")}
          </Button>
          <Button variant="secondary" size="sm" onClick={() => onOpenTab("settings")}>
            <Settings className="h-3.5 w-3.5" /> {t("adm.tab.settings")}
          </Button>
        </div>
      </Card>
    </div>
  );
}

/* ============================== Data sources ============================== */

function SourcesTab({
  sources, stats, t, locale,
}: {
  sources: ReturnType<typeof useApi<DataSource[]>>;
  stats: ReturnType<typeof useApi<import("@/lib/types").AdminStats>>;
  t: TFunc;
  locale: string;
}) {
  const reloadSources = sources.reload;
  const reloadStats = stats.reload;
  const anyRunning = useMemo(() => (sources.data ?? []).some((s) => s.status === "running"), [sources.data]);

  const [pending, setPending] = useState<DataSource | null>(null);
  const [busy, setBusy] = useState(false);
  const [refreshingKey, setRefreshingKey] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<unknown>(null);

  useEffect(() => {
    if (!anyRunning) return;
    const id = window.setInterval(() => reloadSources(), 5000);
    return () => window.clearInterval(id);
  }, [anyRunning, reloadSources]);

  const confirmRefresh = async () => {
    if (!pending) return;
    const src = pending;
    setBusy(true);
    setRefreshingKey(src.key);
    setError(null);
    setNotice(null);
    try {
      const res: DataSourceRefreshResponse = await api.admin.refreshDataSource(src.key);
      setNotice(t("adm.sources.refreshStarted", { name: src.name, message: res.message }));
      setPending(null);
      reloadSources();
      reloadStats();
    } catch (err) {
      setError(err);
      setPending(null);
      reloadSources();
    } finally {
      setBusy(false);
      setRefreshingKey(null);
    }
  };

  return (
    <div className="space-y-4">
      {notice ? (
        <Alert tone="success" className="items-center" action={<button type="button" onClick={() => setNotice(null)} className="cursor-pointer text-xs font-semibold underline underline-offset-2">{t("common.close")}</button>}>
          {notice}
        </Alert>
      ) : null}
      {error ? <Alert tone="danger">{describeError(error)}</Alert> : null}
      {anyRunning ? (
        <Alert tone="info" className="items-center">
          <RefreshCw className="mr-1.5 inline h-3.5 w-3.5 animate-spin" /> {t("adm.sources.background")}
        </Alert>
      ) : null}

      <Card className="overflow-hidden">
        <div className="flex flex-col gap-3 p-5 pb-4 sm:flex-row sm:items-start sm:justify-between">
          <CardHeader title={t("adm.sources.title")} subtitle={t("adm.sources.subtitle")} icon={<Database className="h-4.5 w-4.5" />} />
          <Button variant="ghost" size="sm" onClick={reloadSources} loading={sources.loading && Boolean(sources.data)}>
            <RefreshCw className="h-3.5 w-3.5" /> {t("common.retry")}
          </Button>
        </div>

        {sources.loading && !sources.data ? (
          <LoadingBlock rows={4} label={t("common.loading")} />
        ) : sources.error ? (
          <div className="p-5 pt-0"><ErrorState error={sources.error} onRetry={reloadSources} compact /></div>
        ) : !sources.data || sources.data.length === 0 ? (
          <EmptyState icon={<Database className="h-5 w-5" />} title={t("common.empty")} />
        ) : (
          <TableWrap>
            <thead>
              <tr>
                <Th>{t("adm.sources.col.source")}</Th>
                <Th>{t("adm.sources.org")}</Th>
                <Th>{t("adm.sources.col.status")}</Th>
                <Th align="right">{t("adm.sources.col.records")}</Th>
                <Th>{t("adm.sources.col.refreshed")}</Th>
                <Th align="right">{t("adm.sources.col.actions")}</Th>
              </tr>
            </thead>
            <tbody>
              {sources.data.map((s) => {
                const running = s.status === "running";
                const canRefresh = REFRESHABLE.has(s.key);
                return (
                  <tr key={s.id} className="align-top transition-colors hover:bg-surface-2">
                    <Td>
                      <div className="flex items-center gap-2">
                        <span className="font-semibold text-fg">{s.name}</span>
                        <span className="rounded bg-surface-3 px-1.5 py-0.5 font-mono text-[10.5px] text-muted">{s.key}</span>
                      </div>
                      <div className="mt-1 max-w-md text-[12px] leading-5 text-muted">{s.description}</div>
                      {s.notes ? <div className="mt-1 max-w-md text-[11.5px] leading-5 text-muted"><span className="font-medium text-fg-2">{t("adm.sources.notes")}:</span> {s.notes}</div> : null}
                      <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-muted">
                        <a href={s.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 font-medium text-primary hover:underline">
                          {t("adm.sources.open")} <ExternalLink className="h-3 w-3" />
                        </a>
                        {s.license ? <span>{t("adm.sources.license")}: {s.license}</span> : null}
                      </div>
                    </Td>
                    <Td className="text-[12.5px]">{s.organization}</Td>
                    <Td>
                      <Badge tone={SOURCE_TONE[s.status] ?? "neutral"} dot>
                        {running ? <RefreshCw className="h-3 w-3 animate-spin" /> : null}
                        {t(`adm.sources.status.${s.status}` as "adm.sources.status.ready")}
                      </Badge>
                    </Td>
                    <Td align="right" className="tnum">{s.record_count != null ? fmtInt(s.record_count, locale) : "—"}</Td>
                    <Td className="whitespace-nowrap text-[12px] text-muted">
                      {s.last_refreshed_at ? fmtDateTime(s.last_refreshed_at, locale) : t("adm.sources.never")}
                      <div className="mt-0.5 text-[11px]">{t("adm.sources.updated")}: {fmtDateTime(s.updated_at, locale)}</div>
                    </Td>
                    <Td align="right">
                      {canRefresh ? (
                        <Button
                          size="sm"
                          variant="secondary"
                          disabled={running || refreshingKey != null}
                          loading={refreshingKey === s.key}
                          onClick={() => setPending(s)}
                        >
                          {refreshingKey !== s.key ? <RefreshCw className={cn("h-3.5 w-3.5", running && "animate-spin")} /> : null}
                          {running ? t("adm.sources.status.running") : t("adm.sources.refresh")}
                        </Button>
                      ) : (
                        <span className="inline-block max-w-44 text-right text-[11px] leading-4 text-muted">{t("adm.sources.notRefreshable")}</span>
                      )}
                    </Td>
                  </tr>
                );
              })}
            </tbody>
          </TableWrap>
        )}
      </Card>

      <ConfirmDialog
        open={Boolean(pending)}
        title={t("adm.sources.confirmTitle")}
        message={
          pending
            ? pending.key === "comtrade"
              ? t("adm.sources.confirmAsync", { name: pending.name })
              : t("adm.sources.confirmSync", { name: pending.name })
            : ""
        }
        confirmLabel={t("adm.sources.refresh")}
        cancelLabel={t("common.cancel")}
        onConfirm={confirmRefresh}
        onCancel={() => setPending(null)}
        loading={busy}
      />
    </div>
  );
}

/* ============================== Users ============================== */

function UsersTab({
  users, t, locale,
}: {
  users: ReturnType<typeof useApi<import("@/lib/types").AdminUsersResponse>>;
  t: TFunc;
  locale: string;
}) {
  const { user: me } = useAuth();
  const [query, setQuery] = useState("");
  const [roleFilter, setRoleFilter] = useState<"all" | "admin" | "user">("all");
  const [statusFilter, setStatusFilter] = useState<"all" | "active" | "inactive">("all");
  const [busyId, setBusyId] = useState<number | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [pending, setPending] = useState<{ user: User; kind: "deactivate" | "demote" | "activate" | "promote" } | null>(null);

  const applyPatch = async (u: User, patch: { role?: "user" | "admin"; is_active?: boolean }) => {
    setBusyId(u.id);
    setError(null);
    setNotice(null);
    try {
      await api.admin.updateUser(u.id, patch);
      setNotice(t("adm.users.updated"));
      users.reload();
    } catch (err) {
      setError(err);
    } finally {
      setBusyId(null);
      setPending(null);
    }
  };

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (users.data?.items ?? []).filter((u) => {
      if (roleFilter !== "all" && u.role !== roleFilter) return false;
      if (statusFilter === "active" && !u.is_active) return false;
      if (statusFilter === "inactive" && u.is_active) return false;
      if (q && !u.full_name.toLowerCase().includes(q) && !u.email.toLowerCase().includes(q) && !(u.company ?? "").toLowerCase().includes(q)) return false;
      return true;
    });
  }, [users.data, query, roleFilter, statusFilter]);

  const onRoleToggle = (u: User) => {
    if (u.role === "admin") setPending({ user: u, kind: "demote" });
    else setPending({ user: u, kind: "promote" });
  };

  const onActiveToggle = (u: User) => {
    if (u.is_active) setPending({ user: u, kind: "deactivate" });
    else setPending({ user: u, kind: "activate" });
  };

  const confirmPending = () => {
    if (!pending) return;
    const { user: u, kind } = pending;
    if (kind === "deactivate") applyPatch(u, { is_active: false });
    else if (kind === "activate") applyPatch(u, { is_active: true });
    else if (kind === "demote") applyPatch(u, { role: "user" });
    else applyPatch(u, { role: "admin" });
  };

  const pendingMessage = () => {
    if (!pending) return "";
    const name = pending.user.full_name;
    switch (pending.kind) {
      case "deactivate":
        return t("adm.users.confirmDeactivate", { name });
      case "activate":
        return t("adm.users.confirmActivate", { name });
      case "demote":
        return t("adm.users.confirmDemote", { name });
      case "promote":
        return t("adm.users.confirmPromote", { name });
    }
  };

  return (
    <div className="space-y-4">
      {notice ? (
        <Alert tone="success" className="items-center" action={<button type="button" onClick={() => setNotice(null)} className="cursor-pointer text-xs font-semibold underline underline-offset-2">{t("common.close")}</button>}>
          {notice}
        </Alert>
      ) : null}
      {error ? <Alert tone="danger">{describeError(error)}</Alert> : null}

      <Card className="overflow-hidden">
        <div className="p-5 pb-4">
          <CardHeader
            title={t("adm.users.title")}
            subtitle={`${t("adm.users.subtitle")}${users.data ? ` · ${t("adm.users.total", { n: users.data.total })}` : ""}`}
            icon={<Users className="h-4.5 w-4.5" />}
          />
          <div className="mt-4 grid gap-3 lg:grid-cols-[minmax(0,1fr)_auto_auto_auto] lg:items-center">
            <div className="relative">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-muted" />
              <Input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={t("adm.users.search")}
                className="pl-9"
                aria-label={t("adm.users.search")}
              />
            </div>
            <Select value={roleFilter} onChange={(e) => setRoleFilter(e.target.value as "all" | "admin" | "user")} aria-label={t("common.role")} className="lg:w-40">
              <option value="all">{t("common.role")}: {t("adm.users.filter.all")}</option>
              <option value="admin">{t("adm.users.filter.admins")}</option>
              <option value="user">{t("adm.users.filter.users")}</option>
            </Select>
            <Select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value as "all" | "active" | "inactive")} aria-label={t("common.status")} className="lg:w-40">
              <option value="all">{t("common.status")}: {t("adm.users.filter.all")}</option>
              <option value="active">{t("adm.users.filter.active")}</option>
              <option value="inactive">{t("adm.users.filter.inactive")}</option>
            </Select>
            <Button variant="ghost" size="sm" onClick={users.reload} loading={users.loading && Boolean(users.data)}>
              <RefreshCw className="h-3.5 w-3.5" /> {t("common.retry")}
            </Button>
          </div>
          <p className="mt-2 flex items-start gap-1.5 text-[11.5px] leading-5 text-muted">
            <Shield className="mt-0.5 h-3.5 w-3.5 shrink-0" /> {t("adm.users.selfHint")}
          </p>
        </div>

        {users.loading && !users.data ? (
          <LoadingBlock rows={4} label={t("common.loading")} />
        ) : users.error ? (
          <div className="p-5 pt-0"><ErrorState error={users.error} onRetry={users.reload} compact /></div>
        ) : !users.data || filtered.length === 0 ? (
          <EmptyState icon={<Users className="h-5 w-5" />} title={t("adm.users.empty")} />
        ) : (
          <TableWrap>
            <thead>
              <tr>
                <Th>{t("adm.users.col.user")}</Th>
                <Th>{t("adm.users.col.role")}</Th>
                <Th>{t("adm.users.col.status")}</Th>
                <Th>{t("adm.users.col.created")}</Th>
                <Th align="right">{t("adm.users.col.actions")}</Th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((u) => {
                const isSelf = me?.id === u.id;
                const busy = busyId === u.id;
                return (
                  <tr key={u.id} className={cn("transition-colors hover:bg-surface-2", isSelf && "bg-primary-soft/25", !u.is_active && "opacity-75")}>
                    <Td>
                      <div className="flex items-center gap-2">
                        <span className="font-semibold text-fg">{u.full_name}</span>
                        {isSelf ? <Badge tone="blue">{t("adm.users.you")}</Badge> : null}
                        {!u.is_active ? <Badge tone="red" dot>{t("adm.users.inactive")}</Badge> : null}
                      </div>
                      <div className="mt-0.5 text-[12px] text-muted">{u.email}</div>
                      {u.company ? <div className="mt-0.5 text-[11.5px] text-muted">{u.company}</div> : null}
                    </Td>
                    <Td>
                      <Badge tone={u.role === "admin" ? "violet" : "neutral"} dot>
                        {u.role === "admin" ? t("adm.users.filter.admins") : t("adm.users.filter.users")}
                      </Badge>
                      <div className="mt-0.5 text-[11px] text-muted">#{u.id} · {u.locale}</div>
                    </Td>
                    <Td>
                      <Badge tone={u.is_active ? "green" : "red"} dot>{u.is_active ? t("adm.users.active") : t("adm.users.inactive")}</Badge>
                    </Td>
                    <Td className="whitespace-nowrap text-[12px] text-muted">{fmtDateTime(u.created_at, locale)}</Td>
                    <Td align="right">
                      <div className="flex flex-wrap justify-end gap-1.5">
                        <Button
                          size="sm"
                          variant="secondary"
                          disabled={isSelf || busy}
                          title={isSelf ? t("adm.users.selfHint") : undefined}
                          onClick={() => onRoleToggle(u)}
                        >
                          {u.role === "admin" ? <UserX className="h-3.5 w-3.5" /> : <Shield className="h-3.5 w-3.5" />}
                          {u.role === "admin" ? t("adm.users.makeUser") : t("adm.users.makeAdmin")}
                        </Button>
                        <Button
                          size="sm"
                          variant={u.is_active ? "dangerGhost" : "secondary"}
                          disabled={isSelf || busy}
                          title={isSelf ? t("adm.users.selfHint") : undefined}
                          onClick={() => onActiveToggle(u)}
                        >
                          {u.is_active ? <UserX className="h-3.5 w-3.5" /> : <UserCheck className="h-3.5 w-3.5" />}
                          {u.is_active ? t("adm.users.deactivate") : t("adm.users.activate")}
                        </Button>
                      </div>
                    </Td>
                  </tr>
                );
              })}
            </tbody>
          </TableWrap>
        )}
      </Card>

      <ConfirmDialog
        open={Boolean(pending)}
        title={
          pending?.kind === "deactivate" || pending?.kind === "demote" ? t("common.warnings") : t("common.confirm" as "common.save")
        }
        message={pendingMessage()}
        confirmLabel={t("common.save")}
        cancelLabel={t("common.cancel")}
        onConfirm={confirmPending}
        onCancel={() => setPending(null)}
        loading={busyId != null}
      />
    </div>
  );
}

/* ============================== Settings ============================== */

function SettingsTab({
  config, t, locale,
}: {
  config: ReturnType<typeof useApi<AdminConfig>>;
  t: TFunc;
  locale: string;
}) {
  const [enabled, setEnabled] = useState(false);
  const [temperature, setTemperature] = useState("0.3");
  const [model, setModel] = useState("");
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [fieldErrors, setFieldErrors] = useState<{ temperature?: string; model?: string }>({});

  const cfg = config.data;

  const syncFrom = (src: AdminConfig | null) => {
    if (!src) return;
    setEnabled(src.llm.enabled);
    setTemperature(String(src.llm.temperature));
    setModel(src.llm.model);
  };

  useEffect(() => {
    syncFrom(config.data);
  }, [config.data]);

  const dirty = Boolean(cfg) && (enabled !== cfg!.llm.enabled || temperature !== String(cfg!.llm.temperature) || model !== cfg!.llm.model);

  const save = async (e?: React.FormEvent) => {
    e?.preventDefault();
    setNotice(null);
    setError(null);
    const errs: { temperature?: string; model?: string } = {};
    const temp = Number(temperature);
    if (temperature.trim() === "" || !Number.isFinite(temp) || temp < 0 || temp > 1.5) errs.temperature = t("adm.cfg.errTemp");
    if (model.trim().length === 0) errs.model = t("adm.cfg.errModel");
    setFieldErrors(errs);
    if (Object.keys(errs).length > 0) return;
    setSaving(true);
    try {
      const updated = await api.admin.updateSettings({
        llm_enabled: enabled,
        llm_temperature: Math.round(temp * 100) / 100,
        llm_model: model.trim(),
      });
      config.setData(updated);
      syncFrom(updated);
      setNotice(t("adm.cfg.saved"));
    } catch (err) {
      setError(err);
    } finally {
      setSaving(false);
    }
  };

  if (config.loading && !config.data) {
    return (
      <div className="grid gap-5 xl:grid-cols-2">
        <Card className="space-y-3 p-5"><div className="skeleton h-4 w-40" /><div className="skeleton h-48 w-full" /></Card>
        <Card className="space-y-3 p-5"><div className="skeleton h-4 w-40" /><div className="skeleton h-48 w-full" /></Card>
      </div>
    );
  }
  if (config.error) return <ErrorState error={config.error} onRetry={config.reload} title={t("common.errorTitle")} compact />;
  if (!cfg) return null;

  const llmActive = cfg.llm.configured && cfg.llm.enabled;

  return (
    <div className="space-y-5">
      {notice ? (
        <Alert tone="success" className="items-center" action={<button type="button" onClick={() => setNotice(null)} className="cursor-pointer text-xs font-semibold underline underline-offset-2">{t("common.close")}</button>}>
          {notice}
        </Alert>
      ) : null}
      {error ? <ErrorState error={error} onRetry={() => save()} title={t("common.errorTitle")} compact /> : null}

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)] xl:items-start">
        {/* System + LLM */}
        <div className="space-y-5">
          <Card className="p-5">
            <CardHeader title={t("adm.cfg.systemTitle")} subtitle={t("adm.cfg.subtitle")} icon={<Server className="h-4.5 w-4.5" />} />
            <dl className="mt-4 grid gap-3 sm:grid-cols-2">
              <InfoRow label={t("adm.cfg.environment")} value={<Badge tone={cfg.demo_mode ? "amber" : "blue"} dot>{cfg.env}{cfg.demo_mode ? ` · ${t("adm.cfg.demoMode")}` : ""}</Badge>} />
              <InfoRow label={t("adm.cfg.version")} value={<span className="font-mono text-[12.5px]">{cfg.app_name} v{cfg.version}</span>} />
              <InfoRow label={t("adm.cfg.database")} value={<span className="font-mono text-[12.5px]">{cfg.database_backend}</span>} />
              <InfoRow label={t("adm.cfg.rateLimit")} value={<Badge tone={cfg.rate_limit_enabled ? "green" : "neutral"} dot>{cfg.rate_limit_enabled ? t("adm.cfg.on") : t("adm.cfg.off")}</Badge>} />
              <InfoRow label={t("adm.cfg.demoMode")} value={<Badge tone={cfg.demo_mode ? "amber" : "neutral"}>{cfg.demo_mode ? t("adm.cfg.yes") : t("adm.cfg.no")}</Badge>} />
              <InfoRow label={t("adm.cfg.llm.configured")} value={<Badge tone={cfg.llm.configured ? "green" : "amber"} dot>{cfg.llm.configured ? t("adm.cfg.yes") : t("adm.cfg.no")}</Badge>} />
            </dl>
          </Card>

          <Card className="p-5">
            <CardHeader title={t("adm.cfg.llm")} icon={<Bot className="h-4.5 w-4.5" />} />
            <div className={cn("mt-3 rounded-lg border px-3.5 py-3 text-[12.5px] leading-5", llmActive ? "border-accent/30 bg-accent-soft text-fg-2" : "border-border bg-surface-2 text-fg-2")}>
              <div className="flex items-start gap-2">
                {llmActive ? <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-accent" /> : <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-primary" />}
                <div>
                  <div className="font-semibold text-fg">{llmActive ? t("common.llm") : t("common.offline")}</div>
                  <div className="mt-0.5">{llmActive ? t("adm.cfg.modeOn") : t("adm.cfg.modeOff")}</div>
                </div>
              </div>
            </div>
            {!cfg.llm.configured ? (
              <Alert tone="warn" className="mt-3">
                <span className="inline-flex items-start gap-2"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" /> {t("adm.cfg.llm.notConfigured")}</span>
              </Alert>
            ) : null}
            <dl className="mt-4 grid gap-3 sm:grid-cols-2">
              <InfoRow label={t("adm.cfg.llm.provider")} value={<span className="font-mono text-[12.5px]">{cfg.llm.provider}</span>} />
              <InfoRow label={t("adm.cfg.llm.model")} value={<span className="font-mono text-[12.5px]">{cfg.llm.model}</span>} />
              <InfoRow label={t("adm.cfg.llm.baseUrl")} value={<span className="font-mono text-[12px] break-all">{cfg.llm.base_url_masked}</span>} />
              <InfoRow label={t("adm.cfg.llm.timeout")} value={<span className="tnum text-[12.5px]">{fmtNumber(cfg.llm.timeout_seconds, 0)} s</span>} />
              <InfoRow label={t("adm.cfg.llm.temperature")} value={<span className="tnum text-[12.5px]">{fmtNumber(cfg.llm.temperature, 2)}</span>} />
              <InfoRow label={t("adm.cfg.llm.configured")} value={<Badge tone={cfg.llm.configured ? "green" : "amber"} dot>{cfg.llm.configured ? t("adm.cfg.yes") : t("adm.cfg.no")}</Badge>} />
            </dl>
            <p className="mt-4 flex items-start gap-1.5 text-[11.5px] leading-5 text-muted">
              <Shield className="mt-0.5 h-3.5 w-3.5 shrink-0" /> {t("adm.cfg.llm.secretHint")}
            </p>
          </Card>
        </div>

        {/* LLM editable params + stored settings */}
        <div className="space-y-5">
          <Card className="p-5">
            <CardHeader
              title={t("adm.cfg.settingsTitle")}
              subtitle={t("adm.cfg.llm.secretHint")}
              icon={<Settings className="h-4.5 w-4.5" />}
              action={<Button variant="ghost" size="sm" onClick={config.reload} loading={config.loading && Boolean(config.data)}><RefreshCw className="h-3.5 w-3.5" /> {t("common.retry")}</Button>}
            />
            <form onSubmit={save} noValidate className="mt-4 space-y-4">
              <div className="flex items-start justify-between gap-4 rounded-lg border border-border bg-surface-2 px-3.5 py-3">
                <div>
                  <div className="text-[13px] font-medium text-fg-2">{t("adm.cfg.llmEnabled")}</div>
                  <div className="mt-0.5 text-[11.5px] leading-5 text-muted">{t("adm.cfg.llmEnabledHint")}</div>
                </div>
                <Toggle checked={enabled} onChange={setEnabled} label={t("adm.cfg.llmEnabled")} />
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label={t("adm.cfg.llm.model")} htmlFor="adm-model" required error={fieldErrors.model}>
                  <Input
                    id="adm-model"
                    value={model}
                    onChange={(e) => {
                      setModel(e.target.value);
                      if (fieldErrors.model) setFieldErrors((p) => ({ ...p, model: undefined }));
                    }}
                    placeholder="deepseek-chat"
                    className="font-mono text-[13px]"
                    aria-invalid={Boolean(fieldErrors.model)}
                    maxLength={120}
                  />
                </Field>
                <Field label={t("adm.cfg.llm.temperature")} htmlFor="adm-temp" required error={fieldErrors.temperature}>
                  <Input
                    id="adm-temp"
                    type="number"
                    inputMode="decimal"
                    min={0}
                    max={1.5}
                    step={0.05}
                    value={temperature}
                    onChange={(e) => {
                      setTemperature(e.target.value);
                      if (fieldErrors.temperature) setFieldErrors((p) => ({ ...p, temperature: undefined }));
                    }}
                    className="tnum"
                    aria-invalid={Boolean(fieldErrors.temperature)}
                  />
                </Field>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-4">
                <Button type="button" variant="ghost" onClick={() => { syncFrom(cfg); setFieldErrors({}); setNotice(null); setError(null); }} disabled={!dirty || saving}>
                  <RotateCcw className="h-3.5 w-3.5" /> {t("adm.cfg.reset")}
                </Button>
                <Button type="submit" loading={saving} disabled={!dirty}>
                  {!saving ? <Save className="h-4 w-4" /> : null}
                  {saving ? t("adm.cfg.saving") : t("adm.cfg.save")}
                </Button>
              </div>
            </form>
          </Card>

          <Card className="overflow-hidden">
            <div className="p-5 pb-4">
              <CardHeader title={t("adm.cfg.settings")} icon={<Database className="h-4.5 w-4.5" />} />
            </div>
            {cfg.settings.length === 0 ? (
              <EmptyState icon={<Database className="h-5 w-5" />} title={t("common.empty")} className="py-8" />
            ) : (
              <TableWrap>
                <thead>
                  <tr>
                    <Th>{t("adm.cfg.settings.key")}</Th>
                    <Th>{t("adm.cfg.settings.value")}</Th>
                    <Th>{t("adm.cfg.settings.description")}</Th>
                    <Th align="center">{t("adm.cfg.settings.editableCol")}</Th>
                  </tr>
                </thead>
                <tbody>
                  {cfg.settings.map((s) => (
                    <tr key={s.key}>
                      <Td className="font-mono text-[12px] text-fg">{s.key}</Td>
                      <Td className="max-w-40 truncate font-mono text-[12px]" title={formatSettingValue(s.value)}>{formatSettingValue(s.value)}</Td>
                      <Td className="max-w-xs text-[12px] leading-5 text-muted">{s.description}</Td>
                      <Td align="center">
                        <Badge tone={s.editable ? "green" : "neutral"}>{s.editable ? t("adm.cfg.yes") : t("adm.cfg.settings.readonly")}</Badge>
                      </Td>
                    </tr>
                  ))}
                </tbody>
              </TableWrap>
            )}
          </Card>
        </div>
      </div>

      {/* Model artifacts */}
      <Card className="overflow-hidden">
        <div className="p-5 pb-4">
          <CardHeader title={t("adm.cfg.artifacts")} subtitle={t("adm.cfg.artifactsHint")} icon={<Activity className="h-4.5 w-4.5" />} />
        </div>
        {cfg.model_artifacts.length === 0 ? (
          <EmptyState icon={<Activity className="h-5 w-5" />} title={t("adm.cfg.artifacts.empty")} />
        ) : (
          <TableWrap>
            <thead>
              <tr>
                <Th>{t("adm.cfg.artifacts.name")}</Th>
                <Th>{t("adm.cfg.artifacts.algorithm")}</Th>
                <Th>{t("adm.cfg.artifacts.trained")}</Th>
                <Th align="right">{t("adm.cfg.artifacts.rows")}</Th>
                <Th>{t("adm.cfg.artifacts.metrics")}</Th>
              </tr>
            </thead>
            <tbody>
              {cfg.model_artifacts.map((a, i) => (
                <tr key={`${a.name}-${i}`} className="align-top">
                  <Td className="font-mono text-[12px] font-semibold text-fg">{a.name}</Td>
                  <Td>
                    <Badge tone="blue">{a.algorithm}</Badge>
                  </Td>
                  <Td className="whitespace-nowrap text-[12px] text-muted">
                    <span className="inline-flex items-center gap-1.5"><Clock className="h-3.5 w-3.5" /> {fmtDateTime(a.trained_at, locale)}</span>
                  </Td>
                  <Td align="right" className="tnum">{fmtInt(a.rows, locale)}</Td>
                  <Td>
                    <div className="flex flex-wrap gap-1.5">
                      {Object.entries(a.metrics ?? {}).map(([k, v]) => (
                        <span key={k} className="inline-flex items-center gap-1 rounded-md border border-border bg-surface-2 px-2 py-0.5 text-[11.5px]">
                          <span className="text-muted">{k}:</span>
                          <span className="tnum font-semibold text-fg">{typeof v === "number" ? fmtNumber(v, 4) : String(v)}</span>
                        </span>
                      ))}
                    </div>
                  </Td>
                </tr>
              ))}
            </tbody>
          </TableWrap>
        )}
      </Card>
    </div>
  );
}

function InfoRow({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="rounded-lg border border-border bg-surface-2 px-3.5 py-2.5">
      <dt className="text-[11px] font-medium tracking-wide text-muted uppercase">{label}</dt>
      <dd className="mt-1 text-[13px] text-fg">{value}</dd>
    </div>
  );
}

function formatSettingValue(v: unknown): string {
  if (v == null) return "—";
  if (typeof v === "string") return v;
  if (typeof v === "number" || typeof v === "boolean") return String(v);
  try {
    return JSON.stringify(v);
  } catch {
    return String(v);
  }
}
