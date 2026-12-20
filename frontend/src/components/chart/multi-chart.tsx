"use client";

import { useEffect, useRef } from "react";
import { useTheme } from "next-themes";
import { ColorType, LineSeries, LineStyle, createChart, type Time } from "lightweight-charts";

export type Pt = { time: string; value: number };
export type Line = { name: string; color: string; data: Pt[]; dashed?: boolean };

export function MultiChart({ lines, height = 420 }: { lines: Line[]; height?: number }) {
  const ref = useRef<HTMLDivElement>(null);
  const { resolvedTheme } = useTheme();

  useEffect(() => {
    const el = ref.current;
    if (!el || lines.every((l) => l.data.length === 0)) return;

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

    for (const l of lines) {
      const s = chart.addSeries(LineSeries, {
        color: l.color,
        lineWidth: l.dashed ? 1 : 2,
        lineStyle: l.dashed ? LineStyle.Dashed : LineStyle.Solid,
        priceFormat: { type: "price", precision: 1, minMove: 0.1 },
        priceLineVisible: false,
        lastValueVisible: false,
      });
      s.setData(l.data.map((p) => ({ time: p.time as Time, value: p.value })));
    }

    chart.timeScale().fitContent();
    return () => chart.remove();
  }, [lines, resolvedTheme]);

  return <div ref={ref} className="w-full" style={{ height }} />;
}
