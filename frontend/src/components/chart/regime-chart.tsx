"use client";

import { useEffect, useRef } from "react";
import { useTheme } from "next-themes";
import { ColorType, LineSeries, createChart, type Time } from "lightweight-charts";
import { REGIME_COLORS } from "@/lib/regimes";

export type RegimePoint = { time: string; value: number; regime: string | null };

export function RegimeChart({ points }: { points: RegimePoint[] }) {
  const ref = useRef<HTMLDivElement>(null);
  const { resolvedTheme } = useTheme();

  useEffect(() => {
    const el = ref.current;
    if (!el || points.length === 0) return;

    const dark = resolvedTheme === "dark";
    const muted = getComputedStyle(document.documentElement).getPropertyValue("--muted").trim() || "#6b6b66";
    const grid = dark ? "rgba(255,255,255,0.07)" : "rgba(0,0,0,0.06)";

    const chart = createChart(el, {
      autoSize: true,
      layout: { background: { type: ColorType.Solid, color: "transparent" }, textColor: muted },
      grid: { vertLines: { color: grid }, horzLines: { color: grid } },
      rightPriceScale: { borderColor: grid },
      timeScale: { borderColor: grid },
    });

    const line = chart.addSeries(LineSeries, {
      color: muted,
      lineWidth: 2,
      priceLineVisible: false,
    });
    line.setData(
      points.map((p) => ({
        time: p.time as Time,
        value: p.value,
        color: p.regime ? REGIME_COLORS[p.regime] : muted,
      })),
    );

    chart.timeScale().fitContent();
    return () => chart.remove();
  }, [points, resolvedTheme]);

  return <div ref={ref} className="w-full" style={{ height: 440 }} />;
}
