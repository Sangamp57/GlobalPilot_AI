"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  Building2, CalendarRange, CheckCircle2, Eye, EyeOff, FileText, KeyRound, LogOut, Mail, Save, Shield, ShieldCheck, User as UserIcon,
} from "lucide-react";
import { AuthGate } from "@/components/guards";
import { useAuth, useI18n } from "@/components/providers";
import {
  Alert, Badge, Button, Card, CardHeader, ErrorState, Field, Input, Select, buttonClass,
} from "@/components/ui";
import { api } from "@/lib/api";
import { fmtDate } from "@/lib/format";
import type { Locale } from "@/lib/types";

export default function ProfilePage() {
  return (
    <AuthGate>
      <ProfileInner />
    </AuthGate>
  );
}

function ProfileInner() {
  const { t, locale, setLocale } = useI18n();
  const { user, setUser, logout, isAdmin } = useAuth();

  /* ------------------------------ Profile form ------------------------------ */
  const [fullName, setFullName] = useState("");
  const [company, setCompany] = useState("");
  const [prefLocale, setPrefLocale] = useState<Locale>(locale);
  const [nameError, setNameError] = useState<string | null>(null);
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileError, setProfileError] = useState<unknown>(null);
  const [profileNotice, setProfileNotice] = useState<string | null>(null);

  useEffect(() => {
    if (!user) return;
    setFullName(user.full_name);
    setCompany(user.company ?? "");
    setPrefLocale(user.locale ?? locale);
  }, [user, locale]);

  /* ------------------------------ Password form ------------------------------ */
  const [currentPw, setCurrentPw] = useState("");
  const [newPw, setNewPw] = useState("");
  const [confirmPw, setConfirmPw] = useState("");
  const [showCurrent, setShowCurrent] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [pwErrors, setPwErrors] = useState<Record<string, string>>({});
  const [savingPw, setSavingPw] = useState(false);
  const [pwError, setPwError] = useState<unknown>(null);
  const [pwNotice, setPwNotice] = useState<string | null>(null);

  if (!user) return null;

  const saveProfile = async (e?: React.FormEvent) => {
    e?.preventDefault();
    setProfileNotice(null);
    setProfileError(null);
    const name = fullName.trim();
    if (name.length < 1) {
      setNameError(t("prof.errName"));
      return;
    }
    setNameError(null);
    setSavingProfile(true);
    try {
      const updated = await api.auth.updateMe({
        full_name: name,
        company: company.trim() ? company.trim() : null,
        locale: prefLocale,
      });
      setUser(updated);
      setLocale(updated.locale ?? prefLocale);
      setProfileNotice(t("prof.saved"));
    } catch (err) {
      setProfileError(err);
    } finally {
      setSavingProfile(false);
    }
  };

  const savePassword = async (e?: React.FormEvent) => {
    e?.preventDefault();
    setPwNotice(null);
    setPwError(null);
    const errs: Record<string, string> = {};
    if (currentPw.length === 0) errs.current = t("prof.errCurrent");
    if (newPw.length < 8) errs.new = t("prof.errNew");
    if (confirmPw !== newPw) errs.confirm = t("prof.errConfirm");
    if (newPw.length >= 8 && newPw === currentPw) errs.new = t("prof.errSame");
    setPwErrors(errs);
    if (Object.keys(errs).length > 0) return;
    setSavingPw(true);
    try {
      const updated = await api.auth.updateMe({ current_password: currentPw, new_password: newPw });
      setUser(updated);
      setCurrentPw("");
      setNewPw("");
      setConfirmPw("");
      setPwNotice(t("prof.passwordSaved"));
    } catch (err) {
      setPwError(err);
    } finally {
      setSavingPw(false);
    }
  };

  const dirty = fullName.trim() !== user.full_name || (company.trim() || "") !== (user.company ?? "") || prefLocale !== (user.locale ?? "en");

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-fg sm:text-[28px] sm:leading-9">{t("prof.title")}</h1>
        <p className="mt-1.5 max-w-3xl text-sm leading-6 text-muted">{t("prof.subtitle")}</p>
      </div>

      {/* Identity strip */}
      <Card className="flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-4">
          <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-primary text-lg font-semibold text-primary-fg shadow-sm">
            {user.full_name.trim().split(/\s+/).slice(0, 2).map((s) => s[0]?.toUpperCase() ?? "").join("") || <UserIcon className="h-6 w-6" />}
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="truncate text-lg font-semibold tracking-tight text-fg">{user.full_name}</h2>
              <Badge tone={isAdmin ? "violet" : "blue"} dot>
                {isAdmin ? <Shield className="h-3 w-3" /> : <UserIcon className="h-3 w-3" />}
                {isAdmin ? t("prof.roleAdmin") : t("prof.roleUser")}
              </Badge>
            </div>
            <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[12.5px] text-muted">
              <span className="inline-flex items-center gap-1.5"><Mail className="h-3.5 w-3.5" /> {user.email}</span>
              {user.company ? <span className="inline-flex items-center gap-1.5"><Building2 className="h-3.5 w-3.5" /> {user.company}</span> : null}
              <span className="inline-flex items-center gap-1.5"><CalendarRange className="h-3.5 w-3.5" /> {t("prof.memberSince")}: {fmtDate(user.created_at, locale)}</span>
            </div>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          {isAdmin ? (
            <Link href="/admin" className={buttonClass("secondary", "sm")}>
              <ShieldCheck className="h-3.5 w-3.5" /> {t("prof.adminLink")}
            </Link>
          ) : null}
          <Button variant="ghost" size="sm" onClick={logout}>
            <LogOut className="h-3.5 w-3.5" /> {t("common.logout")}
          </Button>
        </div>
      </Card>

      <div className="grid gap-5 xl:grid-cols-2 xl:items-start">
        {/* ------------------------------ Account details ------------------------------ */}
        <Card className="p-5">
          <CardHeader title={t("prof.accountTitle")} subtitle={t("prof.accountHint")} icon={<UserIcon className="h-4.5 w-4.5" />} />
          <form onSubmit={saveProfile} noValidate className="mt-4 space-y-4">
            {profileNotice ? (
              <Alert tone="success" className="items-center">
                <CheckCircle2 className="mr-1 inline h-4 w-4" /> {profileNotice}
              </Alert>
            ) : null}
            {profileError ? <ErrorState error={profileError} onRetry={() => saveProfile()} title={t("common.errorTitle")} compact /> : null}

            <div className="grid gap-4 sm:grid-cols-2">
              <Field label={t("prof.fullName")} htmlFor="pf-name" required error={nameError ?? undefined}>
                <Input
                  id="pf-name"
                  value={fullName}
                  onChange={(e) => {
                    setFullName(e.target.value);
                    if (nameError) setNameError(null);
                  }}
                  maxLength={120}
                  autoComplete="name"
                  aria-invalid={Boolean(nameError)}
                />
              </Field>
              <Field label={t("prof.company")} htmlFor="pf-company" hint={t("common.optional")}>
                <Input id="pf-company" value={company} onChange={(e) => setCompany(e.target.value)} maxLength={120} autoComplete="organization" placeholder={t("auth.companyPlaceholder")} />
              </Field>
              <Field label={t("prof.email")} htmlFor="pf-email" hint={t("prof.emailHint")}>
                <Input id="pf-email" value={user.email} readOnly disabled className="cursor-not-allowed opacity-70" />
              </Field>
              <Field label={t("prof.locale")} htmlFor="pf-locale" hint={t("prof.localeHint")}>
                <Select id="pf-locale" value={prefLocale} onChange={(e) => setPrefLocale(e.target.value as Locale)}>
                  <option value="en">English</option>
                  <option value="zh">简体中文</option>
                </Select>
              </Field>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
              <div className="flex items-center gap-1.5 text-xs text-muted">
                <ShieldCheck className="h-3.5 w-3.5 text-accent" /> {t("prof.role")}: <span className="font-medium text-fg-2">{isAdmin ? t("prof.roleAdmin") : t("prof.roleUser")}</span>
              </div>
              <Button type="submit" loading={savingProfile} disabled={!dirty}>
                {!savingProfile ? <Save className="h-4 w-4" /> : null}
                {savingProfile ? t("prof.savingProfile") : t("prof.saveProfile")}
              </Button>
            </div>
          </form>
        </Card>

        {/* ------------------------------ Password ------------------------------ */}
        <Card className="p-5">
          <CardHeader title={t("prof.securityTitle")} subtitle={t("prof.securityHint")} icon={<KeyRound className="h-4.5 w-4.5" />} />
          <form onSubmit={savePassword} noValidate className="mt-4 space-y-4">
            {pwNotice ? (
              <Alert tone="success" className="items-center">
                <CheckCircle2 className="mr-1 inline h-4 w-4" /> {pwNotice}
              </Alert>
            ) : null}
            {pwError ? <ErrorState error={pwError} onRetry={() => savePassword()} title={t("common.errorTitle")} compact /> : null}

            <Field label={t("prof.currentPassword")} htmlFor="pf-cur" required error={pwErrors.current}>
              <div className="relative">
                <Input
                  id="pf-cur"
                  type={showCurrent ? "text" : "password"}
                  value={currentPw}
                  onChange={(e) => {
                    setCurrentPw(e.target.value);
                    if (pwErrors.current) setPwErrors((p) => ({ ...p, current: "" }));
                  }}
                  autoComplete="current-password"
                  className="pr-10"
                  aria-invalid={Boolean(pwErrors.current)}
                />
                <button
                  type="button"
                  onClick={() => setShowCurrent((v) => !v)}
                  aria-label={showCurrent ? t("auth.hidePassword") : t("auth.showPassword")}
                  className="absolute top-1/2 right-2.5 flex h-6 w-6 -translate-y-1/2 cursor-pointer items-center justify-center rounded text-muted hover:text-fg"
                >
                  {showCurrent ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </Field>

            <Field label={t("prof.newPassword")} htmlFor="pf-new" required error={pwErrors.new} hint={t("auth.passwordHint")}>
              <div className="relative">
                <Input
                  id="pf-new"
                  type={showNew ? "text" : "password"}
                  value={newPw}
                  onChange={(e) => {
                    setNewPw(e.target.value);
                    if (pwErrors.new) setPwErrors((p) => ({ ...p, new: "" }));
                  }}
                  autoComplete="new-password"
                  className="pr-10"
                  aria-invalid={Boolean(pwErrors.new)}
                />
                <button
                  type="button"
                  onClick={() => setShowNew((v) => !v)}
                  aria-label={showNew ? t("auth.hidePassword") : t("auth.showPassword")}
                  className="absolute top-1/2 right-2.5 flex h-6 w-6 -translate-y-1/2 cursor-pointer items-center justify-center rounded text-muted hover:text-fg"
                >
                  {showNew ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </Field>

            <Field label={t("prof.confirmPassword")} htmlFor="pf-confirm" required error={pwErrors.confirm}>
              <Input
                id="pf-confirm"
                type={showNew ? "text" : "password"}
                value={confirmPw}
                onChange={(e) => {
                  setConfirmPw(e.target.value);
                  if (pwErrors.confirm) setPwErrors((p) => ({ ...p, confirm: "" }));
                }}
                autoComplete="new-password"
                aria-invalid={Boolean(pwErrors.confirm)}
              />
            </Field>

            <div className="flex justify-end border-t border-border pt-4">
              <Button type="submit" loading={savingPw} disabled={!currentPw || !newPw || !confirmPw}>
                {!savingPw ? <KeyRound className="h-4 w-4" /> : null}
                {savingPw ? t("prof.updatingPassword") : t("prof.updatePassword")}
              </Button>
            </div>
          </form>
        </Card>
      </div>

      {/* ------------------------------ Workspace shortcuts + session ------------------------------ */}
      <div className="grid gap-5 lg:grid-cols-[1.2fr_1fr]">
        <Card className="p-5">
          <CardHeader title={t("prof.shortcutsTitle")} subtitle={t("prof.shortcutsHint")} icon={<FileText className="h-4.5 w-4.5" />} />
          <div className="mt-3 grid gap-3 sm:grid-cols-3">
            <Link href="/reports" className="group rounded-xl border border-border bg-surface-2 p-3.5 transition-colors hover:border-primary/40 hover:bg-primary-soft">
              <div className="text-[13px] font-semibold text-fg group-hover:text-primary">{t("prof.shortcutReports")}</div>
              <div className="mt-0.5 text-[11.5px] leading-5 text-muted">{t("report.subtitle").slice(0, 70)}…</div>
            </Link>
            <Link href="/profitability" className="group rounded-xl border border-border bg-surface-2 p-3.5 transition-colors hover:border-primary/40 hover:bg-primary-soft">
              <div className="text-[13px] font-semibold text-fg group-hover:text-primary">{t("prof.shortcutProfit")}</div>
              <div className="mt-0.5 text-[11.5px] leading-5 text-muted">{t("profit.subtitle").slice(0, 70)}…</div>
            </Link>
            <Link href="/dashboard" className="group rounded-xl border border-border bg-surface-2 p-3.5 transition-colors hover:border-primary/40 hover:bg-primary-soft">
              <div className="text-[13px] font-semibold text-fg group-hover:text-primary">{t("prof.shortcutDash")}</div>
              <div className="mt-0.5 text-[11.5px] leading-5 text-muted">{t("dash.workspace.subtitle")}</div>
            </Link>
          </div>
        </Card>

        <Card className="p-5">
          <CardHeader title={t("prof.sessionTitle")} subtitle={t("prof.sessionHint")} icon={<LogOut className="h-4.5 w-4.5" />} />
          <div className="mt-3 space-y-2 rounded-lg border border-border bg-surface-2 px-3.5 py-3 text-[12.5px]">
            <div className="flex justify-between gap-3">
              <span className="text-muted">{t("common.email")}</span>
              <span className="truncate font-medium text-fg">{user.email}</span>
            </div>
            <div className="flex justify-between gap-3">
              <span className="text-muted">{t("common.role")}</span>
              <span className="font-medium text-fg">{isAdmin ? t("prof.roleAdmin") : t("prof.roleUser")}</span>
            </div>
            <div className="flex justify-between gap-3">
              <span className="text-muted">{t("common.status")}</span>
              <Badge tone={user.is_active ? "green" : "red"} dot>{user.is_active ? t("adm.users.active") : t("adm.users.inactive")}</Badge>
            </div>
          </div>
          <div className="mt-4 flex justify-end">
            <Button variant="secondary" onClick={logout}>
              <LogOut className="h-4 w-4" /> {t("common.logout")}
            </Button>
          </div>
        </Card>
      </div>
    </div>
  );
}
