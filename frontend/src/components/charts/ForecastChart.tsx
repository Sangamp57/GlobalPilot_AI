"use client";

import { useMemo } from "react";
import type { EChartsOption } from "echarts";
import { EChart, escapeHtml, tooltipStyle, useChartTokens, type ChartTokens } from "./EChart";
import { useI18n } from "@/components/providers";
import { fmtAxisUsd, fmtUsd } from "@/lib/format";
import type { ForecastResponse } from "@/lib/types";

type TFunc = ReturnType<typeof useI18n>["t"];

export function buildForecastOption(res: ForecastResponse, tokens: ChartTokens, t: TFunc, locale: string): EChartsOption {
  const hist = res.history;
  const fc = res.forecast;
  const lastYear = hist.length ? hist[hist.length - 1].year : null;
  const lastValue = hist.length ? hist[hist.length - 1].value : null;
  const histPad = new Array<number | null>(fc.length).fill(null);
  const fcPad = new Array<number | null>(Math.max(0, hist.length - 1)).fill(null);

  const categories = [...hist.map((h) => String(h.year)), ...fc.map((f) => String(f.year))];
  const histData: (number | null)[] = [...hist.map((h) => h.value), ...histPad];
  const forecastData: (number | null)[] = lastValue != null ? [...fcPad, lastValue, ...fc.map((f) => f.value)] : [...fcPad, ...fc.map((f) => f.value)];
  const lowerData: (number | null)[] = lastValue != null ? [...fcPad, lastValue, ...fc.map((f) => f.lower)] : [...fcPad, ...fc.map((f) => f.lower)];
  const bandData: (number | null)[] = lastValue != null ? [...fcPad, lastValue, ...fc.map((f) => Math.max(0, f.upper - f.lower))] : [...fcPad, ...fc.map((f) => Math.max(0, f.upper - f.lower))];

  const histByYear = new Map(hist.map((h) => [h.year, h.value]));
  const fcByYear = new Map(fc.map((f) => [f.year, f]));
  const teal = tokens.palette[1];

  return {
    backgroundColor: "transparent",
    color: [tokens.palette[0], teal],
    legend: {
      top: 0,
      right: 0,
      itemWidth: 14,
      itemHeight: 8,
      icon: "roundRect",
      textStyle: { color: tokens.muted, fontSize: 11.5 },
      data: [t("forecast.chart.history"), t("forecast.chart.forecast"), t("forecast.chart.interval")],
    },
    grid: { left: 8, right: 16, top: 40, bottom: 6, containLabel: true },
    tooltip: {
      trigger: "axis",
      axisPointer: { type: "line", lineStyle: { color: tokens.axis, type: "dashed" } },
      ...tooltipStyle(tokens),
      formatter: (params: unknown) => {
        const arr = params as { axisValue?: string }[];
        const year = Number(arr?.[0]?.axisValue);
        if (!Number.isFinite(year)) return "";
        const rows: string[] = [`<div style="font-weight:600;margin-bottom:3px">${escapeHtml(year)}</div>`];
        const h = histByYear.get(year);
        if (h != null) rows.push(`<div>${escapeHtml(t("forecast.chart.history"))}: <b>${escapeHtml(fmtUsd(h, locale, 3))}</b></div>`);
        const f = fcByYear.get(year);
        if (f) {
          rows.push(`<div>${escapeHtml(t("forecast.chart.forecast"))}: <b>${escapeHtml(fmtUsd(f.value, locale, 3))}</b></div>`);
          rows.push(`<div style="opacity:.85">${escapeHtml(t("forecast.chart.interval"))}: ${escapeHtml(fmtUsd(f.lower, locale, 3))} – ${escapeHtml(fmtUsd(f.upper, locale, 3))}</div>`);
        }
        return rows.join("");
      },
    },
    xAxis: {
      type: "category",
      data: categories,
      boundaryGap: false,
      axisLine: { lineStyle: { color: tokens.axis } },
      axisTick: { show: false },
      axisLabel: { color: tokens.muted, fontSize: 11 },
    },
    yAxis: {
      type: "value",
      scale: true,
      splitLine: { lineStyle: { color: tokens.split } },
      axisLabel: { color: tokens.muted, fontSize: 11, formatter: (v: number) => fmtAxisUsd(v) },
    },
    series: [
      {
        name: t("forecast.chart.history"),
        type: "line",
        data: histData,
        smooth: false,
        symbol: "circle",
        symbolSize: 6,
        connectNulls: false,
        lineStyle: { width: 2.6, color: tokens.palette[0] },
        itemStyle: { color: tokens.palette[0], borderColor: tokens.surface, borderWidth: 1.5 },
        z: 4,
      },
      {
        name: "__lower",
        type: "line",
        stack: "ci",
        data: lowerData,
        symbol: "none",
        silent: true,
        lineStyle: { opacity: 0, width: 0 },
        areaStyle: { opacity: 0 },
        tooltip: { show: false },
        z: 1,
      },
      {
        name: t("forecast.chart.interval"),
        type: "line",
        stack: "ci",
        data: bandData,
        symbol: "none",
        silent: true,
        lineStyle: { opacity: 0, width: 0 },
        areaStyle: { color: teal, opacity: tokens.dark ? 0.22 : 0.16 },
        tooltip: { show: false },
        z: 1,
      },
      {
        name: t("forecast.chart.forecast"),
        type: "line",
        data: forecastData,
        smooth: false,
        symbol: "diamond",
        symbolSize: 7,
        connectNulls: false,
        lineStyle: { width: 2.6, type: "dashed", color: teal },
        itemStyle: { color: teal, borderColor: tokens.surface, borderWidth: 1.5 },
        markLine: lastYear != null
          ? {
              silent: true,
              symbol: "none",
              lineStyle: { color: tokens.axis, type: "dotted", width: 1 },
              label: { show: false },
              data: [{ xAxis: String(lastYear) }],
            }
          : undefined,
        z: 5,
      },
    ],
  };
}

export function ForecastChart({ data, height = 380, className }: { data: ForecastResponse; height?: number; className?: string }) {
  const { t, locale } = useI18n();
  const tokens = useChartTokens();
  const option = useMemo(() => buildForecastOption(data, tokens, t, locale), [data, tokens, t, locale]);
  return <EChart option={option} height={height} className={className} ariaLabel={t("forecast.chart.forecast")} />;
}
