export function cn(...parts: (string | false | null | undefined)[]): string {
  return parts.filter(Boolean).join(" ");
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/** Convert a form string to number | undefined ("", "abc", NaN -> undefined). */
export function num(value: string | number | null | undefined): number | undefined {
  if (value === null || value === undefined) return undefined;
  if (typeof value === "number") return Number.isFinite(value) ? value : undefined;
  const trimmed = value.trim();
  if (trimmed === "") return undefined;
  const n = Number(trimmed);
  return Number.isFinite(n) ? n : undefined;
}

export function uid(prefix = "id"): string {
  return `${prefix}-${Math.random().toString(36).slice(2, 9)}`;
}

export function unique<T>(items: T[]): T[] {
  return Array.from(new Set(items));
}

/** Normalize a weight map so that values sum to 1 (all-zero -> equal weights). */
export function normalizeWeights<K extends string>(weights: Record<K, number>): Record<K, number> {
  const keys = Object.keys(weights) as K[];
  const total = keys.reduce((acc, k) => acc + Math.max(0, weights[k] || 0), 0);
  const out = {} as Record<K, number>;
  for (const k of keys) {
    out[k] = total > 0 ? Math.max(0, weights[k] || 0) / total : 1 / keys.length;
  }
  return out;
}

export function errorMessage(err: unknown): string {
  if (!err) return "Unknown error";
  if (typeof err === "string") return err;
  if (err instanceof Error) return err.message || "Request failed";
  return String(err);
}
