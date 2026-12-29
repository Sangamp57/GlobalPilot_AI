"use client";

import { useMemo } from "react";
import type { EChartsOption } from "echarts";
import { EChart, escapeHtml, tooltipStyle, useChartTokens } from "./EChart";
import { useI18n } from "@/components/providers";
import { fmtPct, fmtScore, fmtUsd } from "@/lib/format";

export interface MapDatum {
  code: string;
  name: string;
  value: number | null;
  importsUsd?: number | null;
  yoyPct?: number | null;
  note?: string;
}

export function WorldMap({
  data,
  height = 420,
  onSelect,
  selectedCode,
  ariaLabel,
  className,
}: {
  data: MapDatum[];
  height?: number;
  onSelect?: (code: string | null) => void;
  selectedCode?: string | null;
  ariaLabel?: string;
  className?: string;
}) {
  const tokens = useChartTokens();
  const { t } = useI18n();

  const option = useMemo<EChartsOption>(() => {
    const byCode = new Map(data.map((d) => [d.code, d]));
    const seriesData = data
      .filter((d): d is MapDatum & { value: number } => d.value != null)
      .map((d) => ({
        name: d.code,
        value: d.value,
        itemStyle: selectedCode && d.code === selectedCode ? { areaColor: "#f59e0b", borderColor: "#f59e0b", borderWidth: 1 } : undefined,
      }));
    return {
      backgroundColor: "transparent",
      tooltip: {
        trigger: "item",
        ...tooltipStyle(tokens),
        formatter: (params: unknown) => {
          const p = params as { name?: string };
          const datum = p.name ? byCode.get(p.name) : undefined;
          if (!datum) return `<span style="opacity:.8">${escapeHtml(p.name ?? "")}</span>`;
          const rows = [
            `<div style="font-weight:600;margin-bottom:4px">${escapeHtml(datum.name)} <span style="opacity:.6">${escapeHtml(datum.code)}</span></div>`,
            `<div>${escapeHtml(t("dash.map.score"))}: <b>${datum.value == null ? "—" : `${fmtScore(datum.value)} / 100`}</b></div>`,
          ];
          if (datum.importsUsd != null) rows.push(`<div>${escapeHtml(t("dash.map.imports"))}: <b>${escapeHtml(fmtUsd(datum.importsUsd))}</b></div>`);
          if (datum.yoyPct != null) rows.push(`<div>${escapeHtml(t("dash.map.yoy"))}: <b>${escapeHtml(fmtPct(datum.yoyPct, 1, true))}</b></div>`);
          if (datum.note) rows.push(`<div style="opacity:.7;margin-top:2px">${escapeHtml(datum.note)}</div>`);
          return rows.join("");
        },
      },
      visualMap: {
        type: "continuous",
        min: 0,
        max: 100,
        left: 6,
        bottom: 6,
        itemWidth: 10,
        itemHeight: 96,
        text: ["100", "0"],
        textStyle: { color: tokens.muted, fontSize: 11 },
        inRange: { color: [tokens.mapLow, tokens.mapMid, tokens.mapHigh] },
        outOfRange: { color: tokens.mapEmpty },
        calculable: false,
        precision: 0,
      },
      series: [
        {
          type: "map",
          map: "gp-world",
          nameProperty: "name",
          roam: true,
          zoom: 1.2,
          center: [12, 16],
          scaleLimit: { min: 0.9, max: 8 },
          selectedMode: false,
          itemStyle: { areaColor: tokens.mapEmpty, borderColor: tokens.mapBorder, borderWidth: 0.6 },
          emphasis: {
            itemStyle: { areaColor: "#f59e0b", borderColor: tokens.mapBorder },
            label: { show: false },
          },
          select: { disabled: true },
          data: seriesData,
        },
      ],
    };
  }, [data, selectedCode, tokens, t]);

  return (
    <EChart
      option={option}
      height={height}
      className={className}
      requiresWorldMap
      ariaLabel={ariaLabel ?? t("dash.map.title")}
      onChartClick={(p) => {
        if (p.name) onSelect?.(p.name);
      }}
    />
  );
}
