"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { Eye, EyeOff, Shield, User as UserIcon } from "lucide-react";
import { AuthShell } from "@/components/auth/AuthShell";
import { useAuth, useI18n } from "@/components/providers";
import { Alert, Button, Card, Field, Input, LoadingBlock } from "@/components/ui";
import { describeError } from "@/lib/api";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function LoginForm() {
  const { t } = useI18n();
  const { login, isAuthenticated, initializing } = useAuth();
  const router = useRouter();
  const searchParams = useSearchParams();
  const next = searchParams.get("next");
  const safeNext = next && next.startsWith("/") && !next.startsWith("//") ? next : "/dashboard";

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPw, setShowPw] = useState(false);
  const [errors, setErrors] = useState<{ email?: string; password?: string }>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!initializing && isAuthenticated) router.replace(safeNext);
  }, [initializing, isAuthenticated, router, safeNext]);

  const validate = () => {
    const nextErrors: { email?: string; password?: string } = {};
    if (!EMAIL_RE.test(email.trim())) nextErrors.email = t("auth.errEmail");
    if (!password) nextErrors.password = t("auth.errPassword");
    setErrors(nextErrors);
    return Object.keys(nextErrors).length === 0;
  };

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (!validate()) return;
    setSubmitting(true);
    try {
      await login(email.trim(), password);
      router.replace(safeNext);
    } catch (err) {
      setFormError(describeError(err));
    } finally {
      setSubmitting(false);
    }
  };

  const fillDemo = (kind: "user" | "admin") => {
    setEmail(kind === "user" ? "demo@globalpilot.ai" : "admin@globalpilot.ai");
    setPassword(kind === "user" ? "Demo1234!" : "Admin1234!");
    setErrors({});
    setFormError(null);
  };

  return (
    <AuthShell title={t("auth.signInTitle")} subtitle={t("auth.signInSubtitle")}>
      <form onSubmit={onSubmit} noValidate className="space-y-4">
        {formError ? <Alert tone="danger">{formError}</Alert> : null}
        <Field label={t("auth.email")} htmlFor="login-email" error={errors.email} required>
          <Input
            id="login-email"
            type="email"
            autoComplete="email"
            placeholder="you@company.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            aria-invalid={Boolean(errors.email)}
            aria-describedby={errors.email ? "login-email-error" : undefined}
          />
        </Field>
        <Field label={t("auth.password")} htmlFor="login-password" error={errors.password} required>
          <div className="relative">
            <Input
              id="login-password"
              type={showPw ? "text" : "password"}
              autoComplete="current-password"
              placeholder="••••••••"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              aria-invalid={Boolean(errors.password)}
              className="pr-10"
            />
            <button
              type="button"
              onClick={() => setShowPw((v) => !v)}
              aria-label={showPw ? t("auth.hidePassword") : t("auth.showPassword")}
              className="absolute top-1/2 right-1.5 flex h-7 w-7 -translate-y-1/2 cursor-pointer items-center justify-center rounded-md text-muted hover:bg-surface-3 hover:text-fg"
            >
              {showPw ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          </div>
        </Field>
        <Button type="submit" loading={submitting} className="w-full" size="lg">
          {submitting ? t("auth.signingIn") : t("common.signIn")}
        </Button>
      </form>

      <Card className="mt-6 border-dashed bg-surface-2 p-4">
        <div className="flex items-baseline justify-between gap-2">
          <div className="text-[13px] font-semibold text-fg">{t("auth.demoTitle")}</div>
          <div className="text-xs text-muted">{t("auth.demoHint")}</div>
        </div>
        <div className="mt-3 grid gap-2 sm:grid-cols-2">
          <button
            type="button"
            onClick={() => fillDemo("user")}
            className="flex cursor-pointer items-center gap-2.5 rounded-lg border border-border bg-surface px-3 py-2 text-left transition-colors hover:border-primary/40 hover:bg-primary-soft/40"
          >
            <UserIcon className="h-4 w-4 shrink-0 text-primary" />
            <span className="min-w-0">
              <span className="block text-xs font-semibold text-fg">{t("auth.demoUser")}</span>
              <span className="block truncate font-mono text-[11px] text-muted">demo@globalpilot.ai</span>
            </span>
          </button>
          <button
            type="button"
            onClick={() => fillDemo("admin")}
            className="flex cursor-pointer items-center gap-2.5 rounded-lg border border-border bg-surface px-3 py-2 text-left transition-colors hover:border-primary/40 hover:bg-primary-soft/40"
          >
            <Shield className="h-4 w-4 shrink-0 text-accent" />
            <span className="min-w-0">
              <span className="block text-xs font-semibold text-fg">{t("auth.demoAdmin")}</span>
              <span className="block truncate font-mono text-[11px] text-muted">admin@globalpilot.ai</span>
            </span>
          </button>
        </div>
      </Card>

      <p className="mt-6 text-center text-[13px] text-muted">
        {t("auth.noAccount")}{" "}
        <Link href="/register" className="font-semibold text-primary underline-offset-2 hover:underline">
          {t("common.signUp")}
        </Link>
      </p>
    </AuthShell>
  );
}

export default function LoginPage() {
  return (
    <Suspense fallback={<div className="flex min-h-screen items-center justify-center"><LoadingBlock rows={2} className="w-80" /></div>}>
      <LoginForm />
    </Suspense>
  );
}
