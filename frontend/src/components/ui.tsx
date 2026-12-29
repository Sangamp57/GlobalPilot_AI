"use client";

import React, { createContext, useCallback, useContext, useEffect, useId, useRef, useState } from "react";
import { AlertTriangle, Check, ChevronDown, Copy, Info, Loader2, X, CircleCheck, CircleAlert } from "lucide-react";
import { cn } from "@/lib/utils";
import { describeError } from "@/lib/api";

/* ---------------------------------- Button ---------------------------------- */

type ButtonVariant = "primary" | "secondary" | "ghost" | "subtle" | "danger" | "dangerGhost" | "accent";
type ButtonSize = "sm" | "md" | "lg" | "icon";

const buttonVariants: Record<ButtonVariant, string> = {
  primary: "bg-primary text-primary-fg hover:bg-primary-hover shadow-sm",
  secondary: "border border-border bg-surface text-fg hover:bg-surface-2 hover:border-border-strong shadow-xs",
  ghost: "text-fg-2 hover:bg-surface-3 hover:text-fg",
  subtle: "bg-primary-soft text-primary hover:brightness-95 dark:hover:brightness-125",
  danger: "bg-danger text-white hover:brightness-110 shadow-sm",
  dangerGhost: "text-danger hover:bg-danger-soft",
  accent: "bg-accent text-accent-fg hover:brightness-110 shadow-sm",
};

const buttonSizes: Record<ButtonSize, string> = {
  sm: "h-8 px-3 text-xs gap-1.5 rounded-lg",
  md: "h-9 px-4 text-sm gap-2 rounded-lg",
  lg: "h-11 px-5 text-sm gap-2 rounded-xl",
  icon: "h-9 w-9 rounded-lg",
};

export interface ButtonProps extends React.ComponentProps<"button"> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
}

export function Button({ variant = "primary", size = "md", loading, className, children, disabled, type, ...rest }: ButtonProps) {
  return (
    <button
      type={type ?? "button"}
      disabled={disabled || loading}
      className={cn(
        "inline-flex shrink-0 cursor-pointer items-center justify-center font-medium whitespace-nowrap transition-all duration-150 select-none disabled:pointer-events-none disabled:opacity-50",
        buttonVariants[variant],
        buttonSizes[size],
        className,
      )}
      {...rest}
    >
      {loading ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : null}
      {children}
    </button>
  );
}

export function buttonClass(variant: ButtonVariant = "primary", size: ButtonSize = "md", className?: string): string {
  return cn(
    "inline-flex shrink-0 cursor-pointer items-center justify-center font-medium whitespace-nowrap transition-all duration-150 select-none disabled:pointer-events-none disabled:opacity-50",
    buttonVariants[variant],
    buttonSizes[size],
    className,
  );
}

/* ---------------------------------- Card ---------------------------------- */

export function Card({ className, children, ...rest }: React.ComponentProps<"div">) {
  return (
    <div className={cn("rounded-xl border border-border bg-surface shadow-card", className)} {...rest}>
      {children}
    </div>
  );
}

export function CardHeader({
  title,
  subtitle,
  action,
  icon,
  className,
}: {
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  action?: React.ReactNode;
  icon?: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("flex flex-wrap items-start justify-between gap-3", className)}>
      <div className="flex min-w-0 items-start gap-2.5">
        {icon ? <div className="mt-0.5 text-primary">{icon}</div> : null}
        <div className="min-w-0">
          <h3 className="text-[15px] leading-6 font-semibold tracking-tight text-fg">{title}</h3>
          {subtitle ? <p className="mt-0.5 text-[13px] leading-5 text-muted">{subtitle}</p> : null}
        </div>
      </div>
      {action ? <div className="flex shrink-0 items-center gap-2">{action}</div> : null}
    </div>
  );
}

/* ---------------------------------- PageHeader ---------------------------------- */

export function PageHeader({
  title,
  subtitle,
  actions,
  eyebrow,
}: {
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  actions?: React.ReactNode;
  eyebrow?: React.ReactNode;
}) {
  return (
    <div className="mb-6 flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
      <div className="min-w-0">
        {eyebrow ? <div className="mb-1.5 text-[11px] font-semibold tracking-[0.14em] text-primary uppercase">{eyebrow}</div> : null}
        <h1 className="text-2xl font-semibold tracking-tight text-fg sm:text-[28px] sm:leading-9">{title}</h1>
        {subtitle ? <p className="mt-1.5 max-w-3xl text-sm leading-6 text-muted">{subtitle}</p> : null}
      </div>
      {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
    </div>
  );
}

/* ---------------------------------- StatCard ---------------------------------- */

export function StatCard({
  label,
  value,
  hint,
  icon,
  tone = "blue",
  loading,
  className,
}: {
  label: React.ReactNode;
  value: React.ReactNode;
  hint?: React.ReactNode;
  icon?: React.ReactNode;
  tone?: "blue" | "teal" | "amber" | "violet" | "neutral" | "green" | "red";
  loading?: boolean;
  className?: string;
}) {
  const tones: Record<string, string> = {
    blue: "bg-primary-soft text-primary",
    teal: "bg-accent-soft text-accent",
    amber: "bg-warn-soft text-warn",
    violet: "bg-violet-soft text-violet",
    neutral: "bg-surface-3 text-fg-2",
    green: "bg-success-soft text-success",
    red: "bg-danger-soft text-danger",
  };
  return (
    <Card className={cn("relative overflow-hidden p-4 sm:p-5", className)}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="text-xs font-medium tracking-wide text-muted uppercase">{label}</div>
          {loading ? (
            <div className="skeleton mt-2.5 h-8 w-24" />
          ) : (
            <div className="tnum mt-1.5 text-2xl leading-8 font-semibold tracking-tight text-fg">{value}</div>
          )}
          {hint ? <div className="mt-1 text-xs leading-5 text-muted">{hint}</div> : null}
        </div>
        {icon ? <div className={cn("flex h-9 w-9 shrink-0 items-center justify-center rounded-lg", tones[tone])}>{icon}</div> : null}
      </div>
    </Card>
  );
}

/* ---------------------------------- Badge ---------------------------------- */

export type BadgeTone = "neutral" | "blue" | "teal" | "amber" | "red" | "green" | "violet" | "navy";

const badgeTones: Record<BadgeTone, string> = {
  neutral: "bg-surface-3 text-fg-2 border-border",
  blue: "bg-primary-soft text-primary border-transparent",
  teal: "bg-accent-soft text-accent border-transparent",
  amber: "bg-warn-soft text-warn border-transparent",
  red: "bg-danger-soft text-danger border-transparent",
  green: "bg-success-soft text-success border-transparent",
  violet: "bg-violet-soft text-violet border-transparent",
  navy: "bg-navy text-white border-transparent",
};

export function Badge({
  tone = "neutral",
  children,
  className,
  dot,
}: {
  tone?: BadgeTone;
  children: React.ReactNode;
  className?: string;
  dot?: boolean;
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 text-[11px] leading-4 font-semibold whitespace-nowrap",
        badgeTones[tone],
        className,
      )}
    >
      {dot ? <span className="h-1.5 w-1.5 rounded-full bg-current" aria-hidden /> : null}
      {children}
    </span>
  );
}

export function GradeBadge({ grade, className }: { grade: string; className?: string }) {
  const map: Record<string, BadgeTone> = { A: "green", B: "blue", C: "amber", D: "red" };
  return (
    <Badge tone={map[grade] ?? "neutral"} className={cn("min-w-6 justify-center px-1.5", className)}>
      {grade}
    </Badge>
  );
}

/* ---------------------------------- Form controls ---------------------------------- */

export const inputClass =
  "w-full rounded-lg border border-border bg-surface px-3 text-sm text-fg placeholder:text-muted/70 transition-colors hover:border-border-strong focus:border-primary focus:ring-2 focus:ring-[var(--ring)] focus:outline-none disabled:cursor-not-allowed disabled:opacity-60 aria-[invalid=true]:border-danger aria-[invalid=true]:ring-danger/20";

export function Field({
  label,
  htmlFor,
  hint,
  error,
  required,
  children,
  className,
}: {
  label?: React.ReactNode;
  htmlFor?: string;
  hint?: React.ReactNode;
  error?: React.ReactNode;
  required?: boolean;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("flex min-w-0 flex-col gap-1.5", className)}>
      {label ? (
        <label htmlFor={htmlFor} className="text-[13px] leading-5 font-medium text-fg-2">
          {label}
          {required ? <span className="ml-0.5 text-danger">*</span> : null}
        </label>
      ) : null}
      {children}
      {error ? (
        <p role="alert" className="text-xs leading-5 text-danger">
          {error}
        </p>
      ) : hint ? (
        <p className="text-xs leading-5 text-muted">{hint}</p>
      ) : null}
    </div>
  );
}

export function Input({ className, ...rest }: React.ComponentProps<"input">) {
  return <input className={cn(inputClass, "h-9", className)} {...rest} />;
}

export function Textarea({ className, rows = 3, ...rest }: React.ComponentProps<"textarea">) {
  return <textarea rows={rows} className={cn(inputClass, "min-h-20 py-2 leading-6", className)} {...rest} />;
}

export function Select({ className, children, ...rest }: React.ComponentProps<"select">) {
  return (
    <select className={cn(inputClass, "h-9 cursor-pointer pr-7", className)} {...rest}>
      {children}
    </select>
  );
}

export function Checkbox({
  label,
  className,
  ...rest
}: React.ComponentProps<"input"> & { label: React.ReactNode }) {
  const id = useId();
  const inputId = rest.id ?? id;
  return (
    <label htmlFor={inputId} className={cn("inline-flex cursor-pointer items-center gap-2 text-sm text-fg-2 select-none", className)}>
      <input
        id={inputId}
        type="checkbox"
        className="h-4 w-4 cursor-pointer rounded border-border-strong accent-[var(--primary)]"
        {...rest}
      />
      <span>{label}</span>
    </label>
  );
}

export function Toggle({
  checked,
  onChange,
  label,
  id,
  disabled,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  label?: React.ReactNode;
  id?: string;
  disabled?: boolean;
}) {
  return (
    <span className="inline-flex items-center gap-2.5">
      <button
        type="button"
        id={id}
        role="switch"
        aria-checked={checked}
        aria-label={typeof label === "string" ? label : undefined}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={cn(
          "relative inline-flex h-5.5 w-10 shrink-0 cursor-pointer items-center rounded-full border border-transparent transition-colors disabled:cursor-not-allowed disabled:opacity-50",
          checked ? "bg-primary" : "bg-border-strong",
        )}
      >
        <span
          className={cn(
            "inline-block h-4 w-4 transform rounded-full bg-white shadow-sm transition-transform",
            checked ? "translate-x-[19px]" : "translate-x-[3px]",
          )}
        />
      </button>
      {label ? (
        <label htmlFor={id} className="cursor-pointer text-sm text-fg-2 select-none">
          {label}
        </label>
      ) : null}
    </span>
  );
}

export function Slider({
  label,
  value,
  onChange,
  min = 0,
  max = 50,
  step = 1,
  suffix,
  displayValue,
  id,
  disabled,
}: {
  label: React.ReactNode;
  value: number;
  onChange: (next: number) => void;
  min?: number;
  max?: number;
  step?: number;
  suffix?: string;
  displayValue?: string;
  id?: string;
  disabled?: boolean;
}) {
  const autoId = useId();
  const inputId = id ?? autoId;
  return (
    <div className="w-full">
      <div className="mb-1.5 flex items-baseline justify-between gap-2">
        <label htmlFor={inputId} className="text-[13px] font-medium text-fg-2">
          {label}
        </label>
        <span className="tnum text-xs font-semibold text-fg">
          {displayValue ?? `${value}${suffix ?? ""}`}
        </span>
      </div>
      <input
        id={inputId}
        type="range"
        className="gp-range"
        min={min}
        max={max}
        step={step}
        value={value}
        disabled={disabled}
        onChange={(e) => onChange(Number(e.target.value))}
      />
    </div>
  );
}

/* ---------------------------------- Feedback ---------------------------------- */

export function Spinner({ className, label }: { className?: string; label?: string }) {
  return (
    <span role="status" className={cn("inline-flex items-center gap-2 text-sm text-muted", className)}>
      <Loader2 className="h-4 w-4 animate-spin text-primary" aria-hidden />
      {label ? <span>{label}</span> : null}
    </span>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={cn("skeleton", className)} aria-hidden />;
}

export function LoadingBlock({ label, rows = 3, className }: { label?: string; rows?: number; className?: string }) {
  return (
    <div className={cn("space-y-3 p-5", className)} role="status" aria-live="polite">
      {label ? <span className="sr-only">{label}</span> : null}
      <div className="flex items-center gap-2 text-xs text-muted">
        <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />
        {label ?? "Loading…"}
      </div>
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className="space-y-2">
          <Skeleton className="h-3.5 w-full" />
          <Skeleton className="h-3.5 w-4/5" />
        </div>
      ))}
    </div>
  );
}

const alertTones = {
  info: "border-primary/25 bg-primary-soft text-fg",
  success: "border-success/30 bg-success-soft text-fg",
  warn: "border-warn/30 bg-warn-soft text-fg",
  danger: "border-danger/30 bg-danger-soft text-fg",
} as const;

export function Alert({
  tone = "info",
  title,
  children,
  icon,
  className,
  action,
}: {
  tone?: keyof typeof alertTones;
  title?: React.ReactNode;
  children?: React.ReactNode;
  icon?: React.ReactNode;
  className?: string;
  action?: React.ReactNode;
}) {
  const defaultIcon =
    tone === "warn" || tone === "danger" ? (
      <AlertTriangle className="h-4 w-4 shrink-0 text-warn" />
    ) : tone === "success" ? (
      <CircleCheck className="h-4 w-4 shrink-0 text-success" />
    ) : (
      <Info className="h-4 w-4 shrink-0 text-primary" />
    );
  return (
    <div role={tone === "danger" ? "alert" : undefined} className={cn("flex items-start gap-2.5 rounded-lg border px-3.5 py-3 text-[13px] leading-5", alertTones[tone], className)}>
      <span className="mt-0.5">{icon ?? defaultIcon}</span>
      <div className="min-w-0 flex-1">
        {title ? <div className="font-semibold">{title}</div> : null}
        {children ? <div className={cn("text-fg-2", Boolean(title) && "mt-0.5")}>{children}</div> : null}
      </div>
      {action ? <div className="shrink-0">{action}</div> : null}
    </div>
  );
}

export function EmptyState({
  icon,
  title,
  description,
  action,
  className,
}: {
  icon?: React.ReactNode;
  title: React.ReactNode;
  description?: React.ReactNode;
  action?: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("flex flex-col items-center justify-center px-6 py-12 text-center", className)}>
      <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-xl bg-surface-3 text-muted">
        {icon ?? <Info className="h-5 w-5" />}
      </div>
      <div className="text-sm font-semibold text-fg">{title}</div>
      {description ? <p className="mt-1 max-w-md text-[13px] leading-5 text-muted">{description}</p> : null}
      {action ? <div className="mt-4">{action}</div> : null}
    </div>
  );
}

export function ErrorState({
  error,
  onRetry,
  title,
  retryLabel = "Retry",
  compact,
  className,
}: {
  error: unknown;
  onRetry?: () => void;
  title?: React.ReactNode;
  retryLabel?: string;
  compact?: boolean;
  className?: string;
}) {
  const message = describeError(error);
  return (
    <div
      role="alert"
      className={cn(
        "flex flex-col items-center justify-center rounded-xl border border-danger/25 bg-danger-soft/40 px-6 text-center",
        compact ? "py-6" : "py-12",
        className,
      )}
    >
      <div className="mb-2.5 flex h-10 w-10 items-center justify-center rounded-xl bg-danger-soft text-danger">
        <CircleAlert className="h-5 w-5" />
      </div>
      <div className="text-sm font-semibold text-fg">{title ?? "Something went wrong"}</div>
      <p className="mt-1 max-w-lg text-[13px] leading-5 break-words text-muted">{message}</p>
      {onRetry ? (
        <Button variant="secondary" size="sm" onClick={onRetry} className="mt-4">
          {retryLabel}
        </Button>
      ) : null}
    </div>
  );
}

export function InlineError({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  if (!error) return null;
  return (
    <div role="alert" className="flex items-start justify-between gap-3 rounded-lg border border-danger/25 bg-danger-soft px-3.5 py-2.5 text-[13px] leading-5 text-danger">
      <span className="break-words">{describeError(error)}</span>
      {onRetry ? (
        <button type="button" onClick={onRetry} className="shrink-0 cursor-pointer font-semibold underline underline-offset-2">
          Retry
        </button>
      ) : null}
    </div>
  );
}

/* ---------------------------------- Table ---------------------------------- */

export function TableWrap({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <div className={cn("w-full overflow-x-auto", className)}>
      <table className="w-full border-collapse text-left text-[13px]">{children}</table>
    </div>
  );
}

export function Th({ children, className, align = "left", ...rest }: React.ComponentProps<"th"> & { align?: "left" | "right" | "center" }) {
  return (
    <th
      scope="col"
      className={cn(
        "border-b border-border bg-surface-2 px-3 py-2.5 text-[11px] font-semibold tracking-wider whitespace-nowrap text-muted uppercase first:pl-4 last:pr-4",
        align === "right" && "text-right",
        align === "center" && "text-center",
        className,
      )}
      {...rest}
    >
      {children}
    </th>
  );
}

export function Td({ children, className, align = "left", ...rest }: React.ComponentProps<"td"> & { align?: "left" | "right" | "center" }) {
  return (
    <td
      className={cn(
        "border-b border-border/70 px-3 py-2.5 align-middle text-fg-2 first:pl-4 last:pr-4",
        align === "right" && "text-right",
        align === "center" && "text-center",
        className,
      )}
      {...rest}
    >
      {children}
    </td>
  );
}

/* ---------------------------------- Modal ---------------------------------- */

export function Modal({
  open,
  onClose,
  title,
  description,
  children,
  footer,
  size = "md",
}: {
  open: boolean;
  onClose: () => void;
  title: React.ReactNode;
  description?: React.ReactNode;
  children: React.ReactNode;
  footer?: React.ReactNode;
  size?: "sm" | "md" | "lg" | "xl";
}) {
  const titleId = useId();
  const panelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const timer = window.setTimeout(() => {
      const first = panelRef.current?.querySelector<HTMLElement>("input, select, textarea, button, [href]");
      first?.focus();
    }, 30);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
      window.clearTimeout(timer);
    };
  }, [open, onClose]);

  if (!open) return null;
  const sizes = { sm: "max-w-md", md: "max-w-lg", lg: "max-w-2xl", xl: "max-w-4xl" };
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center overflow-y-auto bg-navy/55 p-0 backdrop-blur-[2px] sm:items-center sm:p-4" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className={cn("animate-in flex max-h-[92vh] w-full flex-col rounded-t-2xl border border-border bg-surface shadow-pop sm:rounded-2xl", sizes[size])}
      >
        <div className="flex items-start justify-between gap-4 border-b border-border px-5 py-4">
          <div className="min-w-0">
            <h2 id={titleId} className="text-base leading-6 font-semibold text-fg">
              {title}
            </h2>
            {description ? <p className="mt-0.5 text-[13px] leading-5 text-muted">{description}</p> : null}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="-mr-1 flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-lg text-muted transition-colors hover:bg-surface-3 hover:text-fg"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">{children}</div>
        {footer ? <div className="flex flex-wrap items-center justify-end gap-2 border-t border-border bg-surface-2 px-5 py-3.5">{footer}</div> : null}
      </div>
    </div>
  );
}

export function ConfirmDialog({
  open,
  title,
  message,
  confirmLabel = "Delete",
  cancelLabel = "Cancel",
  onConfirm,
  onCancel,
  loading,
  tone = "danger",
}: {
  open: boolean;
  title: React.ReactNode;
  message: React.ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  onConfirm: () => void;
  onCancel: () => void;
  loading?: boolean;
  tone?: "danger" | "primary";
}) {
  return (
    <Modal
      open={open}
      onClose={onCancel}
      title={title}
      size="sm"
      footer={
        <>
          <Button variant="secondary" onClick={onCancel} disabled={loading}>
            {cancelLabel}
          </Button>
          <Button variant={tone === "danger" ? "danger" : "primary"} onClick={onConfirm} loading={loading}>
            {confirmLabel}
          </Button>
        </>
      }
    >
      <div className="text-sm leading-6 text-fg-2">{message}</div>
    </Modal>
  );
}

/* ---------------------------------- CopyButton ---------------------------------- */

export function CopyButton({ text, label = "Copy", copiedLabel = "Copied", className, variant = "ghost" }: { text: string; label?: string; copiedLabel?: string; className?: string; variant?: ButtonVariant }) {
  const [copied, setCopied] = useState(false);
  const timer = useRef<number | null>(null);
  useEffect(() => () => { if (timer.current) window.clearTimeout(timer.current); }, []);
  const onCopy = useCallback(async () => {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
      } else {
        const ta = document.createElement("textarea");
        ta.value = text;
        ta.style.position = "fixed";
        ta.style.opacity = "0";
        document.body.appendChild(ta);
        ta.select();
        document.execCommand("copy");
        ta.remove();
      }
      setCopied(true);
      if (timer.current) window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => setCopied(false), 1600);
    } catch {
      /* clipboard unavailable */
    }
  }, [text]);
  return (
    <Button type="button" variant={variant} size="sm" onClick={onCopy} aria-label={copied ? copiedLabel : label} className={className}>
      {copied ? <Check className="h-3.5 w-3.5 text-success" /> : <Copy className="h-3.5 w-3.5" />}
      <span>{copied ? copiedLabel : label}</span>
    </Button>
  );
}

/* ---------------------------------- Tabs ---------------------------------- */

export function Tabs<T extends string>({
  tabs,
  value,
  onChange,
  className,
  size = "md",
}: {
  tabs: { key: T; label: React.ReactNode; icon?: React.ReactNode; count?: number }[];
  value: T;
  onChange: (key: T) => void;
  className?: string;
  size?: "sm" | "md";
}) {
  return (
    <div role="tablist" className={cn("inline-flex max-w-full flex-wrap items-center gap-1 rounded-lg border border-border bg-surface-2 p-1", className)}>
      {tabs.map((tab) => {
        const active = tab.key === value;
        return (
          <button
            key={tab.key}
            role="tab"
            type="button"
            aria-selected={active}
            onClick={() => onChange(tab.key)}
            className={cn(
              "inline-flex cursor-pointer items-center gap-1.5 rounded-md font-medium whitespace-nowrap transition-colors",
              size === "sm" ? "h-7 px-2.5 text-xs" : "h-8 px-3 text-[13px]",
              active ? "bg-surface text-fg shadow-sm ring-1 ring-border" : "text-muted hover:text-fg",
            )}
          >
            {tab.icon}
            {tab.label}
            {typeof tab.count === "number" ? (
              <span className={cn("tnum ml-0.5 rounded px-1 text-[10px] font-semibold", active ? "bg-primary-soft text-primary" : "bg-surface-3 text-muted")}>{tab.count}</span>
            ) : null}
          </button>
        );
      })}
    </div>
  );
}

/* ---------------------------------- Score helpers ---------------------------------- */

export function ScoreBar({ value, max = 100, tone = "blue", className, showValue }: { value: number | null | undefined; max?: number; tone?: "blue" | "teal" | "amber" | "violet" | "green" | "red"; className?: string; showValue?: boolean }) {
  const pct = value == null ? 0 : Math.max(0, Math.min(100, (value / max) * 100));
  const colors: Record<string, string> = {
    blue: "bg-primary",
    teal: "bg-accent",
    amber: "bg-warn",
    violet: "bg-violet",
    green: "bg-success",
    red: "bg-danger",
  };
  return (
    <div className={cn("flex items-center gap-2", className)}>
      <div className="h-1.5 min-w-12 flex-1 overflow-hidden rounded-full bg-surface-3" role="presentation">
        <div className={cn("h-full rounded-full transition-all duration-500", colors[tone])} style={{ width: `${pct}%` }} />
      </div>
      {showValue ? <span className="tnum w-9 shrink-0 text-right text-xs font-semibold text-fg">{value == null ? "—" : Math.round(value)}</span> : null}
    </div>
  );
}

/* ---------------------------------- Dropdown / Menu ---------------------------------- */

interface MenuCtx { close: () => void }
const MenuCtx = createContext<MenuCtx>({ close: () => {} });

export function Menu({ trigger, children, align = "right", className }: { trigger: React.ReactNode; children: React.ReactNode; align?: "left" | "right"; className?: string }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onDoc = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", onDoc);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDoc);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);
  return (
    <div ref={ref} className={cn("relative", className)}>
      <div onClick={() => setOpen((v) => !v)}>{trigger}</div>
      {open ? (
        <MenuCtx.Provider value={{ close: () => setOpen(false) }}>
          <div className={cn("animate-in absolute z-40 mt-1.5 min-w-48 rounded-xl border border-border bg-surface p-1.5 shadow-pop", align === "right" ? "right-0" : "left-0")}>
            {children}
          </div>
        </MenuCtx.Provider>
      ) : null}
    </div>
  );
}

export function MenuItem({ children, onClick, danger, icon, disabled }: { children: React.ReactNode; onClick?: () => void; danger?: boolean; icon?: React.ReactNode; disabled?: boolean }) {
  const { close } = useContext(MenuCtx);
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={() => {
        close();
        onClick?.();
      }}
      className={cn(
        "flex w-full cursor-pointer items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-[13px] transition-colors disabled:cursor-not-allowed disabled:opacity-50",
        danger ? "text-danger hover:bg-danger-soft" : "text-fg-2 hover:bg-surface-3 hover:text-fg",
      )}
    >
      {icon}
      {children}
    </button>
  );
}

export function Collapsible({ title, children, defaultOpen = false, className }: { title: React.ReactNode; children: React.ReactNode; defaultOpen?: boolean; className?: string }) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div className={cn("rounded-lg border border-border bg-surface-2", className)}>
      <button type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open} className="flex w-full cursor-pointer items-center justify-between gap-2 px-3.5 py-2.5 text-left text-[13px] font-semibold text-fg">
        {title}
        <ChevronDown className={cn("h-4 w-4 shrink-0 text-muted transition-transform", open && "rotate-180")} />
      </button>
      {open ? <div className="border-t border-border px-3.5 py-3 text-[13px] leading-6 text-fg-2">{children}</div> : null}
    </div>
  );
}

export function SourceList({ sources, className }: { sources: { name: string; url: string; license?: string; detail?: string }[] | null | undefined; className?: string }) {
  if (!sources || sources.length === 0) return null;
  return (
    <ul className={cn("space-y-1.5 text-xs leading-5 text-muted", className)}>
      {sources.map((s, i) => (
        <li key={`${s.name}-${i}`} className="flex flex-wrap items-baseline gap-x-1.5">
          <span className="font-medium text-fg-2">{s.name}</span>
          {s.detail ? <span>— {s.detail}</span> : null}
          {s.license ? <span className="text-[11px]">({s.license})</span> : null}
          {s.url ? (
            <a href={s.url} target="_blank" rel="noopener noreferrer" className="text-primary underline-offset-2 hover:underline">
              {s.url}
            </a>
          ) : null}
        </li>
      ))}
    </ul>
  );
}
