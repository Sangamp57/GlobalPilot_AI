"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import {
  Bot, Calculator, FileText, Factory, Globe, LayoutDashboard, Lock, LogOut, Megaphone, Menu, Moon, Package,
  Shield, Sun, Swords, TrendingUp, User as UserIcon, X,
} from "lucide-react";
import { Logo } from "@/components/shell/Logo";
import { useAuth, useI18n, useLocaleSwitch, useTheme } from "@/components/providers";
import { Menu as UIMenu, MenuItem } from "@/components/ui";
import type { TKey } from "@/lib/i18n";
import type { Locale } from "@/lib/types";
import { cn } from "@/lib/utils";
import { initials } from "@/lib/format";

interface NavItem {
  href: string;
  key: TKey;
  icon: React.ComponentType<{ className?: string }>;
  auth?: boolean;
  admin?: boolean;
}

const NAV_GROUPS: { key: TKey; items: NavItem[] }[] = [
  {
    key: "nav.group.overview",
    items: [{ href: "/dashboard", key: "nav.dashboard", icon: LayoutDashboard }],
  },
  {
    key: "nav.group.discover",
    items: [
      { href: "/products", key: "nav.products", icon: Package },
      { href: "/markets", key: "nav.markets", icon: Globe },
      { href: "/forecast", key: "nav.forecast", icon: TrendingUp },
    ],
  },
  {
    key: "nav.group.strategy",
    items: [
      { href: "/competitors", key: "nav.competitors", icon: Swords, auth: true },
      { href: "/suppliers", key: "nav.suppliers", icon: Factory, auth: true },
      { href: "/profitability", key: "nav.profitability", icon: Calculator },
      { href: "/marketing", key: "nav.marketing", icon: Megaphone },
      { href: "/assistant", key: "nav.assistant", icon: Bot },
    ],
  },
  {
    key: "nav.group.workspace",
    items: [
      { href: "/reports", key: "nav.reports", icon: FileText, auth: true },
      { href: "/profile", key: "nav.profile", icon: UserIcon, auth: true },
      { href: "/admin", key: "nav.admin", icon: Shield, admin: true },
    ],
  },
];

export function LocaleSwitcher({ compact }: { compact?: boolean }) {
  const { locale } = useI18n();
  const switchLocale = useLocaleSwitch();
  const options: { value: Locale; label: string }[] = [
    { value: "en", label: "EN" },
    { value: "zh", label: "中文" },
  ];
  return (
    <div role="group" aria-label="Language" className="inline-flex items-center rounded-lg border border-border bg-surface-2 p-0.5">
      {options.map((opt) => (
        <button
          key={opt.value}
          type="button"
          onClick={() => switchLocale(opt.value)}
          aria-pressed={locale === opt.value}
          className={cn(
            "h-7 cursor-pointer rounded-md px-2 text-xs font-semibold transition-colors",
            locale === opt.value ? "bg-surface text-fg shadow-sm ring-1 ring-border" : "text-muted hover:text-fg",
            compact && "px-1.5",
          )}
        >
          {opt.label}
        </button>
      ))}
    </div>
  );
}

export function ThemeToggle() {
  const { theme, toggleTheme } = useTheme();
  return (
    <button
      type="button"
      onClick={toggleTheme}
      aria-label={theme === "dark" ? "Switch to light theme" : "Switch to dark theme"}
      title={theme === "dark" ? "Light mode" : "Dark mode"}
      className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg border border-border bg-surface text-fg-2 transition-colors hover:bg-surface-2 hover:text-fg"
    >
      {theme === "dark" ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
    </button>
  );
}

function SidebarContent({ onNavigate }: { onNavigate?: () => void }) {
  const pathname = usePathname();
  const { t } = useI18n();
  const { isAuthenticated, isAdmin } = useAuth();

  return (
    <div className="flex h-full flex-col">
      <div className="flex h-16 shrink-0 items-center justify-between px-5">
        <Link href="/" onClick={onNavigate} className="rounded-lg focus-visible:outline-offset-4" aria-label="GlobalPilot AI home">
          <Logo dark />
        </Link>
      </div>
      <nav aria-label="Main navigation" className="min-h-0 flex-1 overflow-y-auto px-3 pt-2 pb-4">
        {NAV_GROUPS.map((group) => {
          const items = group.items.filter((item) => !item.admin || isAdmin);
          if (items.length === 0) return null;
          return (
            <div key={group.key} className="mb-5">
              <div className="mb-1.5 px-3 text-[10px] font-semibold tracking-[0.16em] text-slate-500 uppercase">{t(group.key)}</div>
              <ul className="space-y-0.5">
                {items.map((item) => {
                  const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
                  const locked = Boolean(item.auth) && !isAuthenticated;
                  const href = locked ? `/login?next=${encodeURIComponent(item.href)}` : item.href;
                  const Icon = item.icon;
                  return (
                    <li key={item.href}>
                      <Link
                        href={href}
                        onClick={onNavigate}
                        aria-current={active ? "page" : undefined}
                        className={cn(
                          "group relative flex items-center gap-3 rounded-lg px-3 py-2 text-[13.5px] font-medium transition-colors",
                          active ? "bg-white/[0.09] text-white" : "text-slate-400 hover:bg-white/[0.05] hover:text-slate-100",
                        )}
                      >
                        {active ? <span className="absolute top-1/2 left-0 h-5 w-[3px] -translate-y-1/2 rounded-r-full bg-[var(--accent)]" aria-hidden /> : null}
                        <Icon className={cn("h-[18px] w-[18px] shrink-0", active ? "text-[var(--accent)]" : "text-slate-500 group-hover:text-slate-300")} />
                        <span className="flex-1 truncate">{t(item.key)}</span>
                        {locked ? <Lock className="h-3.5 w-3.5 text-slate-500" aria-label={t("nav.needAccount")} /> : null}
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </div>
          );
        })}
      </nav>
      <div className="mx-3 mb-3 rounded-xl border border-white/[0.07] bg-white/[0.035] px-3.5 py-3">
        <div className="flex items-center gap-2 text-[11px] font-semibold tracking-wide text-slate-300 uppercase">
          <span className="relative flex h-2 w-2">
            <span className="absolute inline-flex h-full w-full rounded-full bg-[var(--accent)] opacity-60" />
            <span className="relative inline-flex h-2 w-2 rounded-full bg-[var(--accent)]" />
          </span>
          Offline-first platform
        </div>
        <p className="mt-1.5 text-[11.5px] leading-5 text-slate-400">UN Comtrade · World Bank · ECB rates. Every figure is traceable to a source.</p>
      </div>
    </div>
  );
}

function Topbar({ onOpenMenu }: { onOpenMenu: () => void }) {
  const pathname = usePathname();
  const router = useRouter();
  const { t } = useI18n();
  const { user, isAuthenticated, isAdmin, logout } = useAuth();

  let title = "GlobalPilot AI";
  for (const group of NAV_GROUPS) {
    for (const item of group.items) {
      if (pathname === item.href || pathname.startsWith(`${item.href}/`)) {
        title = t(item.key);
        break;
      }
    }
    if (title !== "GlobalPilot AI") break;
  }

  return (
    <header className="sticky top-0 z-30 border-b border-border bg-bg/85 backdrop-blur-md">
      <div className="flex h-16 items-center justify-between gap-3 px-4 sm:px-6 lg:px-8">
        <div className="flex min-w-0 items-center gap-3">
          <button
            type="button"
            onClick={onOpenMenu}
            aria-label={t("nav.openMenu")}
            className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg border border-border bg-surface text-fg-2 hover:bg-surface-2 lg:hidden"
          >
            <Menu className="h-4.5 w-4.5" />
          </button>
          <div className="flex min-w-0 items-center gap-2 text-sm">
            <span className="hidden text-muted sm:inline">GlobalPilot AI</span>
            <span className="hidden text-border-strong sm:inline">/</span>
            <span className="truncate font-semibold text-fg">{title}</span>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <LocaleSwitcher />
          <ThemeToggle />
          {isAuthenticated && user ? (
            <UIMenu
              trigger={
                <button
                  type="button"
                  className="flex h-9 cursor-pointer items-center gap-2 rounded-lg border border-border bg-surface pr-2 pl-1.5 text-left transition-colors hover:bg-surface-2"
                  aria-label="User menu"
                >
                  <span className="flex h-6.5 w-6.5 items-center justify-center rounded-md bg-primary text-[10.5px] font-bold text-white">
                    {initials(user.full_name || user.email)}
                  </span>
                  <span className="hidden max-w-28 truncate text-[13px] font-medium text-fg sm:inline">{user.full_name || user.email}</span>
                </button>
              }
            >
              <div className="border-b border-border px-2.5 pt-1 pb-2.5">
                <div className="truncate text-[13px] font-semibold text-fg">{user.full_name}</div>
                <div className="truncate text-xs text-muted">{user.email}</div>
                <span className="mt-1.5 inline-block rounded bg-primary-soft px-1.5 py-0.5 text-[10px] font-semibold tracking-wide text-primary uppercase">{user.role}</span>
              </div>
              <div className="pt-1">
                <MenuItem icon={<UserIcon className="h-4 w-4" />} onClick={() => router.push("/profile")}>
                  {t("nav.profile")}
                </MenuItem>
                {isAdmin ? (
                  <MenuItem icon={<Shield className="h-4 w-4" />} onClick={() => router.push("/admin")}>
                    {t("nav.admin")}
                  </MenuItem>
                ) : null}
                <MenuItem
                  icon={<LogOut className="h-4 w-4" />}
                  danger
                  onClick={() => {
                    logout();
                    router.push("/");
                  }}
                >
                  {t("common.logout")}
                </MenuItem>
              </div>
            </UIMenu>
          ) : (
            <Link
              href="/login"
              className="inline-flex h-9 items-center rounded-lg bg-primary px-3.5 text-[13px] font-semibold text-white shadow-sm transition-colors hover:bg-primary-hover"
            >
              {t("common.signIn")}
            </Link>
          )}
        </div>
      </div>
    </header>
  );
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const pathname = usePathname();
  const { t } = useI18n();

  useEffect(() => {
    setMobileOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!mobileOpen) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setMobileOpen(false);
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [mobileOpen]);

  return (
    <div className="min-h-screen bg-bg">
      <a href="#main-content" className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-[60] focus:rounded-lg focus:bg-primary focus:px-3 focus:py-2 focus:text-sm focus:text-white">
        Skip to content
      </a>

      {/* Desktop sidebar */}
      <aside className="fixed inset-y-0 left-0 z-40 hidden w-[252px] bg-navy lg:block">
        <SidebarContent />
      </aside>

      {/* Mobile drawer */}
      {mobileOpen ? (
        <div className="fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true" aria-label={t("nav.openMenu")}>
          <div className="absolute inset-0 bg-navy/60 backdrop-blur-[2px]" onClick={() => setMobileOpen(false)} />
          <aside className="animate-in absolute inset-y-0 left-0 w-[272px] max-w-[85vw] bg-navy shadow-pop">
            <button
              type="button"
              onClick={() => setMobileOpen(false)}
              aria-label={t("common.close")}
              className="absolute top-4 right-3 flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg text-slate-400 hover:bg-white/10 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
            <SidebarContent onNavigate={() => setMobileOpen(false)} />
          </aside>
        </div>
      ) : null}

      <div className="flex min-h-screen flex-col lg:pl-[252px]">
        <Topbar onOpenMenu={() => setMobileOpen(true)} />
        <main id="main-content" className="mx-auto w-full max-w-[1440px] flex-1 px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
          {children}
        </main>
        <footer className="mx-auto w-full max-w-[1440px] px-4 pb-6 text-[11.5px] text-muted sm:px-6 lg:px-8">
          GlobalPilot AI · Team Newton · Yunnan University — figures are derived from public data and explicit assumptions, not investment advice.
        </footer>
      </div>
    </div>
  );
}
