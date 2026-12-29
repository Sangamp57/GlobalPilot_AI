"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Eye, EyeOff } from "lucide-react";
import { AuthShell } from "@/components/auth/AuthShell";
import { useAuth, useI18n } from "@/components/providers";
import { Alert, Button, Field, Input, Select } from "@/components/ui";
import { describeError } from "@/lib/api";
import type { Locale } from "@/lib/types";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export default function RegisterPage() {
  const { t, locale } = useI18n();
  const { register, isAuthenticated, initializing } = useAuth();
  const router = useRouter();

  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [company, setCompany] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [prefLocale, setPrefLocale] = useState<Locale>(locale);
  const [showPw, setShowPw] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    setPrefLocale(locale);
  }, [locale]);

  useEffect(() => {
    if (!initializing && isAuthenticated) router.replace("/dashboard");
  }, [initializing, isAuthenticated, router]);

  const validate = () => {
    const e: Record<string, string> = {};
    if (fullName.trim().length < 2) e.fullName = t("auth.errName");
    if (!EMAIL_RE.test(email.trim())) e.email = t("auth.errEmail");
    if (password.length < 8) e.password = t("auth.errPassword");
    if (confirm !== password) e.confirm = t("auth.errConfirm");
    setErrors(e);
    return Object.keys(e).length === 0;
  };

  const onSubmit = async (ev: React.FormEvent) => {
    ev.preventDefault();
    setFormError(null);
    if (!validate()) return;
    setSubmitting(true);
    try {
      await register({
        email: email.trim(),
        password,
        full_name: fullName.trim(),
        company: company.trim() || undefined,
        locale: prefLocale,
      });
      router.replace("/dashboard");
    } catch (err) {
      setFormError(describeError(err));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AuthShell title={t("auth.signUpTitle")} subtitle={t("auth.signUpSubtitle")}>
      <form onSubmit={onSubmit} noValidate className="space-y-4">
        {formError ? <Alert tone="danger">{formError}</Alert> : null}
        <Field label={t("auth.fullName")} htmlFor="reg-name" error={errors.fullName} required>
          <Input id="reg-name" autoComplete="name" placeholder="Ada Lovelace" value={fullName} onChange={(e) => setFullName(e.target.value)} aria-invalid={Boolean(errors.fullName)} />
        </Field>
        <Field label={t("auth.email")} htmlFor="reg-email" error={errors.email} required>
          <Input id="reg-email" type="email" autoComplete="email" placeholder="you@company.com" value={email} onChange={(e) => setEmail(e.target.value)} aria-invalid={Boolean(errors.email)} />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={t("auth.company")} htmlFor="reg-company" hint={t("common.optional")}>
            <Input id="reg-company" autoComplete="organization" placeholder={t("auth.companyPlaceholder")} value={company} onChange={(e) => setCompany(e.target.value)} />
          </Field>
          <Field label={t("auth.preferredLanguage")} htmlFor="reg-locale">
            <Select id="reg-locale" value={prefLocale} onChange={(e) => setPrefLocale(e.target.value as Locale)}>
              <option value="en">English</option>
              <option value="zh">简体中文</option>
            </Select>
          </Field>
        </div>
        <Field label={t("auth.password")} htmlFor="reg-password" error={errors.password} hint={t("auth.passwordHint")} required>
          <div className="relative">
            <Input
              id="reg-password"
              type={showPw ? "text" : "password"}
              autoComplete="new-password"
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
        <Field label={t("auth.confirmPassword")} htmlFor="reg-confirm" error={errors.confirm} required>
          <Input id="reg-confirm" type={showPw ? "text" : "password"} autoComplete="new-password" placeholder="••••••••" value={confirm} onChange={(e) => setConfirm(e.target.value)} aria-invalid={Boolean(errors.confirm)} />
        </Field>
        <Button type="submit" loading={submitting} className="w-full" size="lg">
          {submitting ? t("auth.creating") : t("common.signUp")}
        </Button>
      </form>
      <p className="mt-6 text-center text-[13px] text-muted">
        {t("auth.hasAccount")}{" "}
        <Link href="/login" className="font-semibold text-primary underline-offset-2 hover:underline">
          {t("common.signIn")}
        </Link>
      </p>
    </AuthShell>
  );
}
