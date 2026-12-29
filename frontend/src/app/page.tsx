"use client";

import Link from "next/link";
import { useMemo } from "react";
import {
  ArrowRight, BarChart3, Check, CircleCheck, Database, FileText, Layers, ListChecks, ShieldCheck, TrendingUp,
  Workflow, Zap,
} from "lucide-react";
import { Logo } from "@/components/shell/Logo";
import { LocaleSwitcher, ThemeToggle } from "@/components/shell/AppShell";
import { useAuth, useI18n } from "@/components/providers";
import { Badge, Card, ErrorState, Skeleton, buttonClass } from "@/components/ui";
import { useApi } from "@/lib/hooks";
import { api } from "@/lib/api";
import { fmtInt } from "@/lib/format";
import type { AgentInfo } from "@/lib/types";

const AGENT_ORDER = [
  "orchestrator", "product_discovery", "market_intelligence", "demand_forecasting", "competitor_analysis",
  "supplier_evaluation", "profitability_analysis", "localized_marketing", "trade_intelligence",
];

const PIPELINE = [
  "product_discovery", "market_intelligence", "demand_forecasting", "competitor_analysis",
  "supplier_evaluation", "profitability_analysis", "localized_marketing", "trade_intelligence",
];

export default function LandingPage() {
  const { t, locale } = useI18n();
  const { isAuthenticated } = useAuth();
  const overview = useApi((signal) => api.dashboard.overview(signal), []);
  const agents = useApi((signal) => api.agents.list(signal), []);

  const sortedAgents = useMemo(() => {
    const list = agents.data ?? [];
    return [...list].sort((a, b) => AGENT_ORDER.indexOf(a.key) - AGENT_ORDER.indexOf(b.key));
  }, [agents.data]);

  const kpis = overview.data?.kpis;

  return (
    <div className="min-h-screen bg-bg">
      {/* ---------------- Hero (always navy) ---------------- */}
      <div className="relative overflow-hidden bg-navy text-slate-200">
        <div className="bg-grid pointer-events-none absolute inset-0 opacity-70" aria-hidden />
        <div className="pointer-events-none absolute -top-40 right-[-10%] h-[520px] w-[520px] rounded-full bg-primary/25 blur-[120px]" aria-hidden />
        <div className="pointer-events-none absolute -bottom-48 left-[-5%] h-[420px] w-[420px] rounded-full bg-[#0f8f83]/20 blur-[120px]" aria-hidden />

        <div className="relative mx-auto w-full max-w-7xl px-5 sm:px-8">
          <header className="flex h-[72px] items-center justify-between gap-4">
            <Link href="/" aria-label="GlobalPilot AI home" className="rounded-lg">
              <Logo dark />
            </Link>
            <nav className="hidden items-center gap-7 text-[13.5px] font-medium text-slate-300 md:flex" aria-label="Landing navigation">
              <a href="#platform" className="transition-colors hover:text-white">{t("landing.nav.features")}</a>
              <a href="#workflow" className="transition-colors hover:text-white">{t("landing.nav.workflow")}</a>
              <a href="#agents" className="transition-colors hover:text-white">{t("landing.nav.agents")}</a>
            </nav>
            <div className="flex items-center gap-2">
              <div className="hidden sm:block"><LocaleSwitcher /></div>
              <ThemeToggle />
              {isAuthenticated ? (
                <Link href="/dashboard" className={buttonClass("accent", "md", "ml-1")}>
                  {t("landing.hero.ctaPrimary")}
                  <ArrowRight className="h-4 w-4" />
                </Link>
              ) : (
                <>
                  <Link href="/login" className="hidden h-9 items-center rounded-lg px-3 text-[13px] font-semibold text-slate-200 transition-colors hover:bg-white/10 hover:text-white sm:inline-flex">
                    {t("common.signIn")}
                  </Link>
                  <Link href="/register" className={buttonClass("accent", "md", "ml-1")}>
                    {t("common.signUp")}
                  </Link>
                </>
              )}
            </div>
          </header>

          <section className="grid gap-12 pt-12 pb-16 lg:grid-cols-[1.05fr_0.95fr] lg:items-center lg:pt-16 lg:pb-20">
            <div className="animate-rise">
              <div className="inline-flex items-center gap-2 rounded-full border border-white/12 bg-white/[0.06] px-3 py-1 text-xs font-medium text-slate-200">
                <span className="h-1.5 w-1.5 rounded-full bg-[var(--accent)]" aria-hidden />
                {t("landing.hero.badge")}
              </div>
              <h1 className="text-balance mt-5 text-[34px] leading-[1.12] font-semibold tracking-tight text-white sm:text-5xl lg:text-[54px]">
                {t("landing.hero.title1")}
                <br />
                <span className="text-[#5fe3d3]">{t("landing.hero.title2")}</span>
              </h1>
              <p className="mt-5 max-w-xl text-[15px] leading-7 text-slate-300 sm:text-base">{t("landing.hero.subtitle")}</p>
              <div className="mt-7 flex flex-wrap items-center gap-3">
                <Link href={isAuthenticated ? "/reports" : "/dashboard"} className={buttonClass("accent", "lg")}>
                  {isAuthenticated ? t("nav.reports") : t("landing.hero.ctaPrimary")}
                  <ArrowRight className="h-4 w-4" />
                </Link>
                <a href="#platform" className="inline-flex h-11 items-center gap-2 rounded-xl border border-white/15 bg-white/[0.04] px-5 text-sm font-semibold text-white transition-colors hover:bg-white/10">
                  {t("landing.hero.ctaSecondary")}
                </a>
              </div>
              <p className="mt-5 flex items-start gap-2 text-[13px] leading-5 text-slate-400">
                <Check className="mt-0.5 h-4 w-4 shrink-0 text-[#5fe3d3]" />
                {t("landing.hero.note")}
              </p>
            </div>

            {/* Product visual: orchestrator pipeline mock (decorative, no data figures) */}
            <div className="animate-rise relative mx-auto w-full max-w-[520px] [animation-delay:120ms]">
              <div className="absolute -inset-4 rounded-[28px] border border-white/[0.06] bg-white/[0.02]" aria-hidden />
              <div className="relative rounded-2xl border border-white/10 bg-[#0d1d3a]/90 p-5 shadow-[0_30px_80px_-30px_rgba(0,0,0,0.7)] backdrop-blur">
                <div className="flex items-center justify-between">
                  <div>
                    <div className="text-[11px] font-semibold tracking-[0.16em] text-slate-400 uppercase">Orchestrator</div>
                    <div className="mt-0.5 text-[15px] font-semibold text-white">{t("landing.workflow.step4.title")}</div>
                  </div>
                  <span className="inline-flex items-center gap-1.5 rounded-md bg-[#0f8f83]/20 px-2 py-1 text-[11px] font-semibold text-[#5fe3d3]">
                    <CircleCheck className="h-3.5 w-3.5" /> LangGraph
                  </span>
                </div>
                <div className="mt-4 grid grid-cols-2 gap-2">
                  {PIPELINE.map((key, i) => {
                    const info = sortedAgents.find((a) => a.key === key);
                    const label = info ? (locale === "zh" ? info.name_zh : info.name) : key.replaceAll("_", " ");
                    return (
                      <div key={key} className="flex items-center gap-2 rounded-lg border border-white/[0.07] bg-white/[0.035] px-2.5 py-2">
                        <span className="tnum flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-white/[0.07] text-[10px] font-semibold text-slate-300">{i + 1}</span>
                        <span className="truncate text-[12px] font-medium text-slate-200">{label}</span>
                        <Check className="ml-auto h-3.5 w-3.5 shrink-0 text-[#5fe3d3]" />
                      </div>
                    );
                  })}
                </div>
                <div className="mt-4 rounded-xl border border-white/[0.07] bg-[#081428] p-4">
                  <div className="flex items-center justify-between text-[11px] font-semibold tracking-[0.14em] text-slate-400 uppercase">
                    <span>Market score (0–100)</span>
                    <span className="text-[#5fe3d3]">Explainable</span>
                  </div>
                  <div className="mt-3 space-y-2.5">
                    {["Market size", "Growth", "Momentum", "Economic strength", "Openness", "Stability"].map((name, i) => (
                      <div key={name} className="flex items-center gap-3">
                        <span className="w-28 shrink-0 text-[11.5px] text-slate-400">{name}</span>
                        <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-white/[0.07]">
                          <div className="h-full rounded-full bg-gradient-to-r from-[#5583fb] to-[#2dcfbd]" style={{ width: `${88 - i * 9}%` }} />
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
                <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-slate-400">
                  <span className="inline-flex items-center gap-1.5"><FileText className="h-3.5 w-3.5" /> Executive summary</span>
                  <span className="inline-flex items-center gap-1.5"><ListChecks className="h-3.5 w-3.5" /> Evidence &amp; sources</span>
                  <span className="inline-flex items-center gap-1.5"><ShieldCheck className="h-3.5 w-3.5" /> Limitations stated</span>
                </div>
              </div>
            </div>
          </section>

          {/* Live data coverage strip */}
          <section aria-label={t("landing.live.title")} className="relative -mb-px border-t border-white/[0.08] py-6">
            {overview.loading ? (
              <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
                {[0, 1, 2, 3].map((i) => (
                  <div key={i} className="space-y-2">
                    <Skeleton className="h-3 w-20 !bg-white/10" />
                    <Skeleton className="h-6 w-24 !bg-white/10" />
                  </div>
                ))}
              </div>
            ) : overview.error || !kpis ? (
              <p className="text-[13px] text-slate-400">{t("landing.live.unavailable")}</p>
            ) : (
              <div className="grid grid-cols-2 gap-x-6 gap-y-5 md:grid-cols-5">
                <div className="text-[11px] font-semibold tracking-[0.16em] text-slate-500 uppercase md:pt-1">{t("landing.live.title")}</div>
                <LiveStat label={t("landing.live.markets")} value={fmtInt(kpis.markets)} />
                <LiveStat label={t("landing.live.products")} value={fmtInt(kpis.products)} />
                <LiveStat label={t("landing.live.observations")} value={fmtInt(kpis.trade_observations)} />
                <LiveStat label={t("landing.live.years")} value={kpis.year_min && kpis.year_max ? `${kpis.year_min} – ${kpis.year_max}` : "—"} />
              </div>
            )}
          </section>
        </div>
      </div>

      {/* ---------------- Pillars ---------------- */}
      <section id="platform" className="mx-auto w-full max-w-7xl scroll-mt-6 px-5 py-20 sm:px-8">
        <div className="max-w-2xl">
          <div className="text-xs font-semibold tracking-[0.16em] text-primary uppercase">Platform</div>
          <h2 className="text-balance mt-2 text-3xl font-semibold tracking-tight text-fg sm:text-[36px] sm:leading-[1.15]">{t("landing.pillars.title")}</h2>
          <p className="mt-3 text-[15px] leading-7 text-muted">{t("landing.pillars.subtitle")}</p>
        </div>
        <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[
            { icon: Layers, title: t("landing.pillar1.title"), desc: t("landing.pillar1.desc") },
            { icon: TrendingUp, title: t("landing.pillar2.title"), desc: t("landing.pillar2.desc") },
            { icon: Zap, title: t("landing.pillar3.title"), desc: t("landing.pillar3.desc") },
            { icon: ShieldCheck, title: t("landing.pillar4.title"), desc: t("landing.pillar4.desc") },
          ].map((p, i) => (
            <Card key={i} className="group relative overflow-hidden p-6 transition-shadow hover:shadow-pop">
              <div className="mb-5 flex h-10 w-10 items-center justify-center rounded-xl bg-primary-soft text-primary">
                <p.icon className="h-5 w-5" />
              </div>
              <h3 className="text-[15px] font-semibold tracking-tight text-fg">{p.title}</h3>
              <p className="mt-2 text-[13.5px] leading-6 text-muted">{p.desc}</p>
              <span className="tnum absolute top-5 right-5 text-xs font-semibold text-muted/50">0{i + 1}</span>
            </Card>
          ))}
        </div>
      </section>

      {/* ---------------- Workflow ---------------- */}
      <section id="workflow" className="border-y border-border bg-surface-2 scroll-mt-0">
        <div className="mx-auto w-full max-w-7xl px-5 py-20 sm:px-8">
          <div className="flex flex-col justify-between gap-4 md:flex-row md:items-end">
            <div className="max-w-2xl">
              <div className="text-xs font-semibold tracking-[0.16em] text-primary uppercase">Workflow</div>
              <h2 className="mt-2 text-3xl font-semibold tracking-tight text-fg sm:text-[36px] sm:leading-[1.15]">{t("landing.workflow.title")}</h2>
              <p className="mt-3 text-[15px] leading-7 text-muted">{t("landing.workflow.subtitle")}</p>
            </div>
            <Link href="/dashboard" className={buttonClass("secondary", "md", "self-start md:self-auto")}>
              {t("landing.hero.ctaPrimary")} <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
          <ol className="mt-12 grid gap-px overflow-hidden rounded-2xl border border-border bg-border md:grid-cols-4">
            {[
              { icon: Database, title: t("landing.workflow.step1.title"), desc: t("landing.workflow.step1.desc") },
              { icon: BarChart3, title: t("landing.workflow.step2.title"), desc: t("landing.workflow.step2.desc") },
              { icon: Workflow, title: t("landing.workflow.step3.title"), desc: t("landing.workflow.step3.desc") },
              { icon: FileText, title: t("landing.workflow.step4.title"), desc: t("landing.workflow.step4.desc") },
            ].map((s, i) => (
              <li key={i} className="bg-surface p-6">
                <div className="flex items-center justify-between">
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-navy text-white">
                    <s.icon className="h-[18px] w-[18px]" />
                  </div>
                  <span className="tnum text-2xl font-semibold text-border-strong">0{i + 1}</span>
                </div>
                <h3 className="mt-5 text-[15px] font-semibold tracking-tight text-fg">{s.title}</h3>
                <p className="mt-2 text-[13.5px] leading-6 text-muted">{s.desc}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      {/* ---------------- Agents ---------------- */}
      <section id="agents" className="mx-auto w-full max-w-7xl scroll-mt-6 px-5 py-20 sm:px-8">
        <div className="max-w-2xl">
          <div className="text-xs font-semibold tracking-[0.16em] text-primary uppercase">Agents</div>
          <h2 className="mt-2 text-3xl font-semibold tracking-tight text-fg sm:text-[36px] sm:leading-[1.15]">{t("landing.agents.title")}</h2>
          <p className="mt-3 text-[15px] leading-7 text-muted">{t("landing.agents.subtitle")}</p>
        </div>

        {agents.loading ? (
          <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {Array.from({ length: 8 }).map((_, i) => (
              <Card key={i} className="space-y-3 p-5">
                <Skeleton className="h-9 w-9 rounded-lg" />
                <Skeleton className="h-4 w-2/3" />
                <Skeleton className="h-3 w-full" />
                <Skeleton className="h-3 w-5/6" />
              </Card>
            ))}
          </div>
        ) : agents.error ? (
          <div className="mt-10">
            <ErrorState error={agents.error} onRetry={agents.reload} title={t("landing.agents.loadError")} compact />
          </div>
        ) : (
          <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {sortedAgents.map((agent) => (
              <AgentCard key={agent.key} agent={agent} />
            ))}
          </div>
        )}
      </section>

      {/* ---------------- CTA ---------------- */}
      <section className="mx-auto w-full max-w-7xl px-5 pb-20 sm:px-8">
        <div className="relative overflow-hidden rounded-2xl bg-navy px-6 py-12 text-center sm:px-12 sm:py-16">
          <div className="bg-grid pointer-events-none absolute inset-0 opacity-60" aria-hidden />
          <div className="pointer-events-none absolute top-[-40%] left-1/2 h-[380px] w-[680px] -translate-x-1/2 rounded-full bg-primary/30 blur-[110px]" aria-hidden />
          <div className="relative">
            <h2 className="text-balance mx-auto max-w-2xl text-2xl font-semibold tracking-tight text-white sm:text-[34px] sm:leading-tight">{t("landing.cta.title")}</h2>
            <p className="mx-auto mt-3 max-w-xl text-[15px] leading-7 text-slate-300">{t("landing.cta.subtitle")}</p>
            <div className="mt-7 flex flex-wrap justify-center gap-3">
              <Link href="/dashboard" className={buttonClass("accent", "lg")}>
                {t("landing.hero.ctaPrimary")} <ArrowRight className="h-4 w-4" />
              </Link>
              {isAuthenticated ? (
                <Link href="/reports" className={buttonClass("secondary", "lg", "border-white/15 bg-white/[0.06] text-white hover:bg-white/10 hover:border-white/25")}>
                  {t("nav.reports")}
                </Link>
              ) : (
                <Link href="/register" className={buttonClass("secondary", "lg", "border-white/15 bg-white/[0.06] text-white hover:bg-white/10 hover:border-white/25")}>
                  {t("landing.cta.createAccount")}
                </Link>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* ---------------- Footer ---------------- */}
      <footer className="border-t border-border">
        <div className="mx-auto flex w-full max-w-7xl flex-col gap-4 px-5 py-8 sm:px-8 md:flex-row md:items-center md:justify-between">
          <div className="flex items-center gap-3">
            <Logo />
          </div>
          <div className="space-y-1 text-xs leading-5 text-muted md:text-right">
            <p>{t("landing.footer.credit")}</p>
            <p>{t("landing.footer.sources")}</p>
          </div>
        </div>
      </footer>
    </div>
  );
}

function LiveStat({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <div className="text-[11px] font-medium tracking-wide text-slate-400 uppercase">{label}</div>
      <div className="tnum mt-1 text-xl font-semibold tracking-tight text-white sm:text-2xl">{value}</div>
    </div>
  );
}

function AgentCard({ agent }: { agent: AgentInfo }) {
  const { t, locale } = useI18n();
  const name = locale === "zh" ? agent.name_zh : agent.name;
  return (
    <Card className="flex flex-col p-5 transition-shadow hover:shadow-pop">
      <div className="flex items-start justify-between gap-3">
        <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary-soft text-primary">
          <Workflow className="h-4.5 w-4.5" />
        </div>
        <Badge tone={agent.llm_optional ? "violet" : "teal"}>{agent.llm_optional ? t("landing.agents.llmOptional") : t("landing.agents.deterministic")}</Badge>
      </div>
      <h3 className="mt-4 text-[15px] font-semibold tracking-tight text-fg">{name}</h3>
      <div className="mt-0.5 text-xs font-medium text-primary">{agent.role_label}</div>
      <p className="mt-2 flex-1 text-[13px] leading-6 text-muted">{agent.description}</p>
      <div className="mt-4 flex flex-wrap gap-1.5">
        {agent.capabilities.slice(0, 3).map((cap) => (
          <span key={cap} className="rounded-md bg-surface-3 px-2 py-0.5 text-[11px] font-medium text-fg-2">{cap}</span>
        ))}
      </div>
      <div className="mt-4 flex items-center gap-4 border-t border-border pt-3 text-[11.5px] text-muted">
        <span className="tnum"><strong className="font-semibold text-fg-2">{agent.inputs.length}</strong> {t("landing.agents.inputs")}</span>
        <span className="tnum"><strong className="font-semibold text-fg-2">{agent.outputs.length}</strong> {t("landing.agents.outputs")}</span>
        <span className="ml-auto truncate" title={agent.data_sources.join(", ")}>{agent.data_sources[0]}</span>
      </div>
    </Card>
  );
}
