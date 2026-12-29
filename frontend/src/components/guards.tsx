"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Lock, ShieldAlert } from "lucide-react";
import { useAuth, useI18n } from "@/components/providers";
import { Card, LoadingBlock, buttonClass } from "@/components/ui";

export function AuthRequired({ nextPath }: { nextPath?: string }) {
  const { t } = useI18n();
  const pathname = usePathname();
  const next = nextPath ?? pathname;
  return (
    <Card className="mx-auto max-w-lg p-8 text-center">
      <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-xl bg-primary-soft text-primary">
        <Lock className="h-5.5 w-5.5" />
      </div>
      <h1 className="text-lg font-semibold tracking-tight text-fg">{t("common.authRequired")}</h1>
      <p className="mx-auto mt-1.5 max-w-sm text-sm leading-6 text-muted">{t("common.authRequiredDesc")}</p>
      <div className="mt-5 flex flex-wrap justify-center gap-2">
        <Link href={`/login?next=${encodeURIComponent(next)}`} className={buttonClass("primary", "md")}>
          {t("common.goToLogin")}
        </Link>
        <Link href="/register" className={buttonClass("secondary", "md")}>
          {t("common.signUp")}
        </Link>
      </div>
    </Card>
  );
}

export function AuthGate({ children, nextPath }: { children: React.ReactNode; nextPath?: string }) {
  const { isAuthenticated, initializing } = useAuth();
  const { t } = useI18n();
  if (initializing) {
    return (
      <Card className="mx-auto max-w-lg">
        <LoadingBlock label={t("common.loading")} rows={2} />
      </Card>
    );
  }
  if (!isAuthenticated) return <AuthRequired nextPath={nextPath} />;
  return <>{children}</>;
}

export function AdminGate({ children }: { children: React.ReactNode }) {
  const { isAuthenticated, isAdmin, initializing } = useAuth();
  const { t } = useI18n();
  if (initializing) {
    return (
      <Card className="mx-auto max-w-lg">
        <LoadingBlock label={t("common.loading")} rows={2} />
      </Card>
    );
  }
  if (!isAuthenticated) return <AuthRequired />;
  if (!isAdmin) {
    return (
      <Card className="mx-auto max-w-lg p-8 text-center">
        <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-xl bg-warn-soft text-warn">
          <ShieldAlert className="h-5.5 w-5.5" />
        </div>
        <h1 className="text-lg font-semibold tracking-tight text-fg">{t("common.adminOnly")}</h1>
        <p className="mx-auto mt-1.5 max-w-sm text-sm leading-6 text-muted">{t("common.adminOnlyDesc")}</p>
        <Link href="/dashboard" className={buttonClass("secondary", "md", "mt-5")}>
          {t("nav.dashboard")}
        </Link>
      </Card>
    );
  }
  return <>{children}</>;
}
