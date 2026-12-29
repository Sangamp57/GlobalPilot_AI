import { describe, expect, it } from "vitest";
import {
  compactNumber, CURRENCIES, fmtAxisUsd, fmtCompactMoney, fmtDate, fmtDateTime, fmtDuration, fmtInt, fmtMoney, fmtNumber, fmtPct,
  fmtScore, fmtUsd, initials, pickName, safeHostname,
} from "@/lib/format";

describe("fmtMoney", () => {
  it("formats USD amounts for the default locale", () => {
    expect(fmtMoney(1234.5)).toBe("$1,235");
    expect(fmtMoney(12.5)).toBe("$12.50");
    expect(fmtMoney(12.5, "USD", "en", 1)).toBe("$12.5");
  });

  it("supports other currencies", () => {
    expect(fmtMoney(10, "EUR", "en")).toBe("€10.00");
    expect(CURRENCIES).toContain("CNY");
    expect(CURRENCIES).toContain("USD");
  });

  it("returns a dash for missing or non-finite values", () => {
    expect(fmtMoney(null)).toBe("—");
    expect(fmtMoney(undefined)).toBe("—");
    expect(fmtMoney(Number.NaN)).toBe("—");
  });
});

describe("compact money helpers", () => {
  it("formats compact currency values", () => {
    expect(fmtCompactMoney(1_230_000_000, "USD", "en", 2)).toMatch(/^\$1\.23B$/);
    expect(fmtCompactMoney(null)).toBe("—");
  });

  it("fmtUsd delegates to compact USD formatting", () => {
    expect(fmtUsd(45_600_000, "en", 1)).toMatch(/^\$45\.6M$/);
    expect(fmtUsd(undefined)).toBe("—");
  });

  it("builds axis-friendly USD labels", () => {
    expect(fmtAxisUsd(2_500_000_000)).toBe("$2.5B");
    expect(fmtAxisUsd(12_000_000_000)).toBe("$12B");
    expect(fmtAxisUsd(450_000_000)).toBe("$450M");
    expect(fmtAxisUsd(45_000_000)).toBe("$45.0M");
    expect(fmtAxisUsd(12_000)).toBe("$12K");
    expect(fmtAxisUsd(250)).toBe("$250");
    expect(fmtAxisUsd(-1_500_000_000)).toBe("$-1.5B");
  });
});

describe("compactNumber", () => {
  it("abbreviates large magnitudes", () => {
    expect(compactNumber(1_500_000_000_000)).toBe("1.5T");
    expect(compactNumber(2_300_000_000)).toBe("2.3B");
    expect(compactNumber(4_500_000)).toBe("4.5M");
    expect(compactNumber(12_300)).toBe("12.3K");
    expect(compactNumber(12.34, 1)).toBe("12.3");
  });

  it("handles negatives and missing values", () => {
    expect(compactNumber(-2_500_000)).toBe("-2.5M");
    expect(compactNumber(null)).toBe("—");
  });
});

describe("number & percentage formatting", () => {
  it("fmtNumber rounds to the requested digits", () => {
    expect(fmtNumber(1234.5678, 2, "en")).toBe("1,234.57");
    expect(fmtNumber(0.5, 2, "en")).toBe("0.5");
    expect(fmtNumber(null)).toBe("—");
  });

  it("fmtInt rounds and adds separators", () => {
    expect(fmtInt(12345.6, "en")).toBe("12,346");
    expect(fmtInt(undefined)).toBe("—");
  });

  it("fmtPct supports optional signs", () => {
    expect(fmtPct(12.345, 1)).toBe("12.3%");
    expect(fmtPct(12.345, 1, true)).toBe("+12.3%");
    expect(fmtPct(-3.2, 1, true)).toBe("-3.2%");
    expect(fmtPct(null)).toBe("—");
  });

  it("fmtScore returns a fixed decimal string", () => {
    expect(fmtScore(72.44)).toBe("72.4");
    expect(fmtScore(72.44, 0)).toBe("72");
    expect(fmtScore(Number.NaN)).toBe("—");
  });
});

describe("date & duration formatting", () => {
  it("formats valid ISO dates and rejects invalid input", () => {
    expect(fmtDate("2026-01-15T12:00:00Z", "en")).toMatch(/2026/);
    expect(fmtDate("not-a-date")).toBe("—");
    expect(fmtDate(null)).toBe("—");
    expect(fmtDateTime("2026-01-15T12:00:00Z", "en")).toMatch(/2026/);
    expect(fmtDateTime("")).toBe("—");
    expect(fmtDateTime("nope")).toBe("—");
  });

  it("fmtDuration picks ms vs seconds", () => {
    expect(fmtDuration(420)).toBe("420 ms");
    expect(fmtDuration(1500)).toBe("1.50 s");
    expect(fmtDuration(12345)).toBe("12.3 s");
    expect(fmtDuration(null)).toBe("—");
  });
});

describe("misc formatters", () => {
  it("initials handles missing and multi-part names", () => {
    expect(initials("Ada Lovelace")).toBe("AL");
    expect(initials("Ada")).toBe("AD");
    expect(initials("  grace   brewster   hopper ")).toBe("GH");
    expect(initials("")).toBe("?");
    expect(initials(null)).toBe("?");
  });

  it("pickName chooses the locale-appropriate name", () => {
    expect(pickName("zh", "China", "中国")).toBe("中国");
    expect(pickName("en", "China", "中国")).toBe("China");
    expect(pickName("zh", "China", null)).toBe("China");
    expect(pickName("en", null, "中国")).toBe("中国");
    expect(pickName("en", null, null)).toBe("—");
  });

  it("safeHostname strips protocol and www", () => {
    expect(safeHostname("https://www.example.com/path?x=1")).toBe("example.com");
    expect(safeHostname("not a url")).toBe("not a url");
    expect(safeHostname(null)).toBe("");
    expect(safeHostname(undefined)).toBe("");
  });
});
