"use client";

import Link from "next/link";
import { ArrowLeft, Check } from "lucide-react";
import { Logo } from "@/components/shell/Logo";
import { LocaleSwitcher, ThemeToggle } from "@/components/shell/AppShell";
import { useI18n } from "@/components/providers";

export function AuthShell({ title, subtitle, children }: { title: string; subtitle: string; children: React.ReactNode }) {
  const { t } = useI18n();
  return (
    <div className="flex min-h-screen bg-bg">
      {/* Brand panel */}
      <aside className="relative hidden w-[44%] max-w-[620px] shrink-0 overflow-hidden bg-navy p-10 text-slate-200 lg:flex lg:flex-col">
        <div className="bg-grid pointer-events-none absolute inset-0 opacity-70" aria-hidden />
        <div className="pointer-events-none absolute -top-32 -left-24 h-[420px] w-[420px] rounded-full bg-primary/25 blur-[110px]" aria-hidden />
        <div className="pointer-events-none absolute -right-24 -bottom-32 h-[380px] w-[380px] rounded-full bg-[#0f8f83]/20 blur-[110px]" aria-hidden />
        <div className="relative">
          <Link href="/" className="inline-block rounded-lg" aria-label="GlobalPilot AI home">
            <Logo dark />
          </Link>
        </div>
        <div className="relative mt-auto">
          <div className="text-[11px] font-semibold tracking-[0.18em] text-[#5fe3d3] uppercase">GlobalPilot AI · 智航跨境</div>
          <h2 className="text-balance mt-3 max-w-md text-[34px] leading-[1.18] font-semibold tracking-tight text-white">{t("auth.brandHeadline")}</h2>
          <ul className="mt-7 space-y-3.5">
            {[t("auth.brandPoint1"), t("auth.brandPoint2"), t("auth.brandPoint3")].map((point) => (
              <li key={point} className="flex items-center gap-3 text-[14.5px] text-slate-300">
                <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#0f8f83]/25 text-[#5fe3d3]">
                  <Check className="h-3 w-3" />
                </span>
                {point}
              </li>
            ))}
          </ul>
          <div className="mt-10 flex items-center gap-4 border-t border-white/10 pt-5 text-[11.5px] text-slate-400">
            <span>UN Comtrade</span>
            <span>·</span>
            <span>World Bank WDI</span>
            <span>·</span>
            <span>ECB reference rates</span>
          </div>
        </div>
      </aside>

      {/* Form panel */}
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="flex items-center justify-between px-5 py-4 sm:px-8">
          <Link href="/" className="inline-flex items-center gap-1.5 text-[13px] font-medium text-muted transition-colors hover:text-fg lg:hidden">
            <ArrowLeft className="h-4 w-4" /> {t("auth.backHome")}
          </Link>
          <div className="hidden lg:block" />
          <div className="flex items-center gap-2">
            <LocaleSwitcher />
            <ThemeToggle />
          </div>
        </div>
        <div className="flex flex-1 items-center justify-center px-5 py-8 sm:px-8">
          <div className="animate-rise w-full max-w-[400px]">
            <div className="mb-7 lg:hidden">
              <Logo />
            </div>
            <h1 className="text-[26px] leading-8 font-semibold tracking-tight text-fg">{title}</h1>
            <p className="mt-1.5 text-sm leading-6 text-muted">{subtitle}</p>
            <div className="mt-7">{children}</div>
          </div>
        </div>
        <div className="px-5 pb-6 text-center text-[11.5px] text-muted sm:px-8">GlobalPilot AI · Team Newton · Yunnan University</div>
      </div>
    </div>
  );
}
