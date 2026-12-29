"use client";

import { useEffect, useMemo, useRef } from "react";
import type { ECharts, EChartsOption } from "echarts";
import { useTheme } from "@/components/providers";
import { cn } from "@/lib/utils";

/* ------------------------------ lazy echarts loader ------------------------------ */

let echartsPromise: Promise<typeof import("echarts")> | null = null;

export function loadEcharts(): Promise<typeof import("echarts")> {
  if (!echartsPromise) echartsPromise = import("echarts");
  return echartsPromise;
}

let worldMapPromise: Promise<void> | null = null;

/** Fetch the Natural Earth GeoJSON and register a copy whose `properties.name` is ISO_A3. */
export function ensureWorldMap(echarts: typeof import("echarts")): Promise<void> {
  if (echarts.getMap("gp-world")) return Promise.resolve();
  if (!worldMapPromise) {
    worldMapPromise = fetch("/geo/world-countries.geojson")
      .then((res) => {
        if (!res.ok) throw new Error(`Failed to load map asset (${res.status})`);
        return res.json();
      })
      .then((geo: { features: { properties: Record<string, unknown> }[] }) => {
        for (const feature of geo.features) {
          const p = feature.properties;
          const iso3 = typeof p.ISO_A3 === "string" && p.ISO_A3 !== "-99" ? p.ISO_A3 : undefined;
          const iso3eh = typeof p.ISO_A3_EH === "string" && p.ISO_A3_EH !== "-99" ? p.ISO_A3_EH : undefined;
          const adm = typeof p.ADM0_A3 === "string" ? p.ADM0_A3 : "";
          p.name = iso3 ?? iso3eh ?? adm;
        }
        echarts.registerMap("gp-world", geo as unknown as Parameters<typeof echarts.registerMap>[1]);
        if (!echarts.getMap("gp-world")) throw new Error("Map registration failed");
      })
      .catch((err) => {
        worldMapPromise = null;
        throw err;
      });
  }
  return worldMapPromise;
}

/* ------------------------------ chart tokens ------------------------------ */

export interface ChartTokens {
  dark: boolean;
  text: string;
  muted: string;
  axis: string;
  split: string;
  tooltipBg: string;
  tooltipBorder: string;
  tooltipText: string;
  surface: string;
  palette: string[];
  mapLow: string;
  mapMid: string;
  mapHigh: string;
  mapEmpty: string;
  mapBorder: string;
  pos: string;
  neg: string;
}

export function chartTokens(dark: boolean): ChartTokens {
  return dark
    ? {
        dark,
        text: "#c2cfe3",
        muted: "#8798b5",
        axis: "#2b3d60",
        split: "rgba(160,190,255,0.08)",
        tooltipBg: "#111c31",
        tooltipBorder: "#2b3d60",
        tooltipText: "#e9eff9",
        surface: "#0c1526",
        palette: ["#6d96ff", "#2dcfbd", "#f5b544", "#ab8dfb", "#fb7185", "#38bdf8", "#a3e635", "#f472b6"],
        mapLow: "#132a52",
        mapMid: "#2f5fd0",
        mapHigh: "#2dcfbd",
        mapEmpty: "#111c31",
        mapBorder: "#0c1526",
        pos: "#4cd683",
        neg: "#f47474",
      }
    : {
        dark,
        text: "#2f3f57",
        muted: "#64748b",
        axis: "#c8d3e2",
        split: "rgba(10,22,40,0.06)",
        tooltipBg: "#0a1628",
        tooltipBorder: "#0a1628",
        tooltipText: "#f1f5f9",
        surface: "#ffffff",
        palette: ["#1d4ed8", "#0f8f83", "#d97706", "#7c3aed", "#e11d48", "#0284c7", "#65a30d", "#db2777"],
        mapLow: "#dbe7ff",
        mapMid: "#5b8def",
        mapHigh: "#0f8f83",
        mapEmpty: "#e9eef5",
        mapBorder: "#ffffff",
        pos: "#15803d",
        neg: "#c81e1e",
      };
}

export function useChartTokens(): ChartTokens {
  const { theme } = useTheme();
  return useMemo(() => chartTokens(theme === "dark"), [theme]);
}

/** Shared tooltip styling for ECharts options. */
export function tooltipStyle(t: ChartTokens) {
  return {
    backgroundColor: t.tooltipBg,
    borderColor: t.tooltipBorder,
    borderWidth: 1,
    padding: [8, 12] as [number, number],
    textStyle: { color: t.tooltipText, fontSize: 12 },
    extraCssText: "border-radius:10px;box-shadow:0 12px 32px -12px rgba(0,0,0,.4);",
  };
}

export function escapeHtml(value: unknown): string {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

/* ------------------------------ EChart component ------------------------------ */

export interface EChartProps {
  option: EChartsOption | null;
  height?: number | string;
  className?: string;
  ariaLabel?: string;
  requiresWorldMap?: boolean;
  onChartClick?: (params: { name?: string; seriesName?: string; dataIndex?: number; data?: unknown }) => void;
  onReady?: (chart: ECharts) => void;
}

export function EChart({ option, height = 320, className, ariaLabel, requiresWorldMap, onChartClick, onReady }: EChartProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const chartRef = useRef<ECharts | null>(null);
  const clickRef = useRef(onChartClick);
  const readyRef = useRef(onReady);

  // Keep the latest callbacks available to the chart instance without writing refs during render.
  useEffect(() => {
    clickRef.current = onChartClick;
    readyRef.current = onReady;
  });

  // Init once.
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    let disposed = false;
    let observer: ResizeObserver | null = null;

    loadEcharts()
      .then((echarts) => {
        if (disposed || !containerRef.current) return;
        const chart = echarts.init(containerRef.current, undefined, { renderer: "canvas" });
        chartRef.current = chart;
        chart.on("click", (params) => {
          clickRef.current?.(params as { name?: string; seriesName?: string; dataIndex?: number; data?: unknown });
        });
        observer = new ResizeObserver(() => {
          if (chartRef.current) chartRef.current.resize();
        });
        observer.observe(containerRef.current);
        readyRef.current?.(chart);
        // Trigger option application.
        chartRef.current.resize();
      })
      .catch(() => {
        /* handled by the option effect */
      });

    return () => {
      disposed = true;
      observer?.disconnect();
      chartRef.current?.dispose();
      chartRef.current = null;
    };
  }, []);

  // Apply option (and lazily register the world map when required).
  useEffect(() => {
    if (!option) return;
    let cancelled = false;
    let raf = 0;
    loadEcharts()
      .then(async (echarts) => {
        if (requiresWorldMap) await ensureWorldMap(echarts);
        if (cancelled) return;
        const apply = () => {
          const chart = chartRef.current;
          if (chart) {
            chart.setOption(option, { notMerge: true });
            chart.resize();
          }
        };
        // Wait one frame so the container has its final size on first paint.
        if (chartRef.current) apply();
        else raf = window.requestAnimationFrame(apply);
      })
      .catch(() => {
        /* map asset failure -> empty chart area; the page keeps working */
      });
    return () => {
      cancelled = true;
      window.cancelAnimationFrame(raf);
    };
  }, [option, requiresWorldMap]);

  return (
    <div className={cn("relative w-full", className)} style={{ height: typeof height === "number" ? `${height}px` : height }}>
      <div
        ref={containerRef}
        role="img"
        aria-label={ariaLabel ?? "Chart"}
        className="h-full w-full"
      />
    </div>
  );
}

export default EChart;
