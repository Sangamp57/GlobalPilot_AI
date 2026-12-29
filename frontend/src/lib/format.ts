import type { Locale } from "./types";

export const CURRENCIES = [
  "USD", "EUR", "GBP", "JPY", "CNY", "AUD", "CAD", "BRL", "INR", "MXN",
  "KRW", "SAR", "PLN", "IDR", "SGD", "MYR",
] as const;

function isNum(v: unknown): v is number {
  return typeof v === "number" && Number.isFinite(v);
}

const localeTag = (locale?: string) => (locale === "zh" ? "zh-CN" : "en-US");

/** Standard money formatting, e.g. $12,345.60 */
export function fmtMoney(value: number | null | undefined, currency = "USD", locale?: string, digits?: number): string {
  if (!isNum(value)) return "—";
  try {
    return new Intl.NumberFormat(localeTag(locale), {
      style: "currency",
      currency,
      minimumFractionDigits: digits ?? (Math.abs(value) >= 1000 ? 0 : 2),
      maximumFractionDigits: digits ?? (Math.abs(value) >= 1000 ? 0 : 2),
    }).format(value);
  } catch {
    return `${currency} ${fmtNumber(value, digits ?? 2)}`;
  }
}

/** Compact money, e.g. $1.23B / $45.6M */
export function fmtCompactMoney(value: number | null | undefined, currency = "USD", locale?: string, digits = 2): string {
  if (!isNum(value)) return "—";
  try {
    return new Intl.NumberFormat(localeTag(locale), {
      style: "currency",
      currency,
      notation: "compact",
      maximumFractionDigits: digits,
    }).format(value);
  } catch {
    return `${currency} ${compactNumber(value, digits)}`;
  }
}

/** Compact USD shorthand used across tables and charts. */
export function fmtUsd(value: number | null | undefined, locale?: string, digits = 2): string {
  return fmtCompactMoney(value, "USD", locale, digits);
}

export function compactNumber(value: number | null | undefined, digits = 1): string {
  if (!isNum(value)) return "—";
  const abs = Math.abs(value);
  if (abs >= 1e12) return `${(value / 1e12).toFixed(digits)}T`;
  if (abs >= 1e9) return `${(value / 1e9).toFixed(digits)}B`;
  if (abs >= 1e6) return `${(value / 1e6).toFixed(digits)}M`;
  if (abs >= 1e3) return `${(value / 1e3).toFixed(digits)}K`;
  return fmtNumber(value, digits);
}

export function fmtNumber(value: number | null | undefined, digits = 2, locale?: string): string {
  if (!isNum(value)) return "—";
  try {
    return new Intl.NumberFormat(localeTag(locale), { maximumFractionDigits: digits, minimumFractionDigits: 0 }).format(value);
  } catch {
    return value.toFixed(digits);
  }
}

export function fmtInt(value: number | null | undefined, locale?: string): string {
  if (!isNum(value)) return "—";
  try {
    return new Intl.NumberFormat(localeTag(locale), { maximumFractionDigits: 0 }).format(Math.round(value));
  } catch {
    return String(Math.round(value));
  }
}

/** Percentage from a percentage value (12.3 -> "12.3%"). */
export function fmtPct(value: number | null | undefined, digits = 1, signed = false): string {
  if (!isNum(value)) return "—";
  const sign = signed && value > 0 ? "+" : "";
  return `${sign}${value.toFixed(digits)}%`;
}

/** Score 0-100 -> "72.4" */
export function fmtScore(value: number | null | undefined, digits = 1): string {
  if (!isNum(value)) return "—";
  return value.toFixed(digits);
}

export function fmtDate(value: string | null | undefined, locale?: string): string {
  if (!value) return "—";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "—";
  try {
    return new Intl.DateTimeFormat(localeTag(locale), { year: "numeric", month: "short", day: "numeric" }).format(d);
  } catch {
    return d.toISOString().slice(0, 10);
  }
}

export function fmtDateTime(value: string | null | undefined, locale?: string): string {
  if (!value) return "—";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "—";
  try {
    return new Intl.DateTimeFormat(localeTag(locale), {
      year: "numeric", month: "short", day: "numeric", hour: "2-digit", minute: "2-digit",
    }).format(d);
  } catch {
    return d.toISOString().replace("T", " ").slice(0, 16);
  }
}

export function fmtDuration(ms: number | null | undefined): string {
  if (!isNum(ms)) return "—";
  if (ms < 1000) return `${Math.round(ms)} ms`;
  return `${(ms / 1000).toFixed(ms < 10000 ? 2 : 1)} s`;
}

export function initials(name: string | null | undefined): string {
  if (!name) return "?";
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

/** Pick the localized name from a pair of name_en / name_zh fields. */
export function pickName(locale: Locale | string, nameEn: string | null | undefined, nameZh?: string | null): string {
  if (locale === "zh" && nameZh) return nameZh;
  return nameEn || nameZh || "—";
}

/** Axis-friendly USD label: $1.2B, $450M */
export function fmtAxisUsd(value: number): string {
  const abs = Math.abs(value);
  if (abs >= 1e12) return `$${(value / 1e12).toFixed(1)}T`;
  if (abs >= 1e9) return `$${(value / 1e9).toFixed(abs >= 1e10 ? 0 : 1)}B`;
  if (abs >= 1e6) return `$${(value / 1e6).toFixed(abs >= 1e8 ? 0 : 1)}M`;
  if (abs >= 1e3) return `$${(value / 1e3).toFixed(0)}K`;
  return `$${value.toFixed(0)}`;
}

export function safeHostname(url: string | null | undefined): string {
  if (!url) return "";
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}
