"use client";

import { useEffect, useRef } from "react";
import { useTheme } from "next-themes";
import { ColorType, LineSeries, LineStyle, createChart, type Time } from "lightweight-charts";

type Pt = { time: string; value: number };

export const COMPARE_COLORS = { a: "#1f7a6d", b: "#c98a1b" };

export function CompareChart({ a, b }: { a: Pt[]; b: Pt[] }) {
  const ref = useRef<HTMLDivElement>(null);
  const { resolvedTheme } = useTheme();

  useEffect(() => {
    const el = ref.current;
    if (!el || (a.length === 0 && b.length === 0)) return;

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

    const add = (data: Pt[], color: string, title: string) => {
      const s = chart.addSeries(LineSeries, {
        color,
        lineWidth: 2,
        title,
        priceFormat: { type: "price", precision: 1, minMove: 0.1 },
        priceLineVisible: false,
      });
      s.setData(data.map((p) => ({ time: p.time as Time, value: p.value })));
      return s;
    };

    const sa = add(a, COMPARE_COLORS.a, "A");
    add(b, COMPARE_COLORS.b, "B");
    sa.createPriceLine({
      price: 100,
      color: muted,
      lineStyle: LineStyle.Dashed,
      lineWidth: 1,
      axisLabelVisible: false,
      title: "",
    });

    chart.timeScale().fitContent();
    return () => chart.remove();
  }, [a, b, resolvedTheme]);

  return <div ref={ref} className="w-full" style={{ height: 420 }} />;
}
