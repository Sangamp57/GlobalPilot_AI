import { describe, expect, it } from "vitest";
import { clamp, cn, errorMessage, normalizeWeights, num, uid, unique } from "@/lib/utils";

describe("cn", () => {
  it("joins truthy class names and skips falsy values", () => {
    expect(cn("a", false, undefined, null, "b", "")).toBe("a b");
  });

  it("returns an empty string when nothing is truthy", () => {
    expect(cn(false, undefined, null, "")).toBe("");
  });
});

describe("clamp", () => {
  it("keeps values inside the range", () => {
    expect(clamp(5, 0, 10)).toBe(5);
    expect(clamp(-3, 0, 10)).toBe(0);
    expect(clamp(42, 0, 10)).toBe(10);
  });
});

describe("num", () => {
  it("parses numeric strings and numbers", () => {
    expect(num("12.5")).toBe(12.5);
    expect(num("  -4 ")).toBe(-4);
    expect(num(0)).toBe(0);
  });

  it("returns undefined for empty, non-numeric and non-finite input", () => {
    expect(num("")).toBeUndefined();
    expect(num("   ")).toBeUndefined();
    expect(num("abc")).toBeUndefined();
    expect(num(undefined)).toBeUndefined();
    expect(num(null)).toBeUndefined();
    expect(num(Number.NaN)).toBeUndefined();
    expect(num(Number.POSITIVE_INFINITY)).toBeUndefined();
  });
});

describe("uid", () => {
  it("creates prefixed, unique ids", () => {
    const a = uid("row");
    const b = uid("row");
    expect(a).toMatch(/^row-[a-z0-9]+$/);
    expect(a).not.toBe(b);
    expect(uid()).toMatch(/^id-[a-z0-9]+$/);
  });
});

describe("unique", () => {
  it("removes duplicates while preserving order", () => {
    expect(unique([3, 1, 3, 2, 1])).toEqual([3, 1, 2]);
    expect(unique([])).toEqual([]);
  });
});

describe("normalizeWeights", () => {
  it("normalizes positive weights so that they sum to 1", () => {
    const out = normalizeWeights({ a: 10, b: 30, c: 60 });
    expect(out.a).toBeCloseTo(0.1, 10);
    expect(out.b).toBeCloseTo(0.3, 10);
    expect(out.c).toBeCloseTo(0.6, 10);
    expect(out.a + out.b + out.c).toBeCloseTo(1, 10);
  });

  it("clamps negative weights to zero", () => {
    const out = normalizeWeights({ a: -5, b: 10 });
    expect(out.a).toBe(0);
    expect(out.b).toBe(1);
  });

  it("falls back to equal weights when everything is zero", () => {
    const out = normalizeWeights({ a: 0, b: 0, c: 0, d: 0 });
    expect(out).toEqual({ a: 0.25, b: 0.25, c: 0.25, d: 0.25 });
  });

  it("returns an empty object for an empty weight map", () => {
    expect(normalizeWeights({})).toEqual({});
  });
});

describe("errorMessage", () => {
  it("extracts readable messages from unknown errors", () => {
    expect(errorMessage("boom")).toBe("boom");
    expect(errorMessage(new Error("failed"))).toBe("failed");
    expect(errorMessage(new Error(""))).toBe("Request failed");
    expect(errorMessage(null)).toBe("Unknown error");
    expect(errorMessage(undefined)).toBe("Unknown error");
    expect(errorMessage(404)).toBe("404");
  });
});
