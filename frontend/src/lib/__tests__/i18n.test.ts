import { describe, expect, it } from "vitest";
import { dict, LOCALES, translate, type TKey } from "@/lib/i18n";

describe("i18n dictionary", () => {
  it("has a non-empty English and Chinese string for every key", () => {
    const entries = Object.entries(dict);
    expect(entries.length).toBeGreaterThan(100);
    for (const [key, pair] of entries) {
      expect(Array.isArray(pair), `${key} should be a tuple`).toBe(true);
      expect(pair, `${key} should have two entries`).toHaveLength(2);
      expect(typeof pair[0], `${key} English`).toBe("string");
      expect(typeof pair[1], `${key} Chinese`).toBe("string");
      expect(pair[0].trim().length, `${key} English should not be empty`).toBeGreaterThan(0);
      expect(pair[1].trim().length, `${key} Chinese should not be empty`).toBeGreaterThan(0);
    }
  });

  it("uses the same interpolation placeholders in both languages", () => {
    const placeholders = (text: string) => Array.from(text.matchAll(/\{([a-zA-Z0-9_]+)\}/g)).map((m) => m[1]).sort();
    for (const [key, pair] of Object.entries(dict)) {
      expect(placeholders(pair[1]), `${key} placeholders`).toEqual(placeholders(pair[0]));
    }
  });

  it("exposes English and Simplified Chinese locale options", () => {
    expect(LOCALES.map((l) => l.value)).toEqual(["en", "zh"]);
    expect(LOCALES[1].label).toBe("简体中文");
  });
});

describe("translate", () => {
  it("returns English and Chinese text for a key", () => {
    expect(translate("en", "common.save")).toBe("Save");
    expect(translate("zh", "common.save")).toBe("保存");
  });

  it("interpolates every occurrence of a variable", () => {
    expect(translate("en", "markets.rankingSub", { n: 12, y: 5 })).toBe("12 candidate markets · 5-year window");
    expect(translate("zh", "markets.rankingSub", { n: 12, y: 5 })).toContain("12");
    expect(translate("zh", "markets.rankingSub", { n: 12, y: 5 })).toContain("5");
  });

  it("leaves unknown placeholders untouched and falls back to the key for missing entries", () => {
    expect(translate("en", "markets.rankingSub" as TKey, { n: 3 })).toContain("{y}");
    expect(translate("en", "does.not.exist" as TKey)).toBe("does.not.exist");
  });
});
