"use client";

import { useEffect, useRef } from "react";
import { useTheme } from "next-themes";
import { AreaSeries, ColorType, LineSeries, createChart, type Time } from "lightweight-charts";

type Pt = { time: string; value: number };

export function SeriesChart({
  data,
  variant,
  height = 260,
  precision = 2,
}: {
  data: Pt[];
  variant: "drawdown" | "line";
  height?: number;
  precision?: number;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const { resolvedTheme } = useTheme();

  useEffect(() => {
    const el = ref.current;
    if (!el || data.length === 0) return;

    const dark = resolvedTheme === "dark";
    const css = getComputedStyle(document.documentElement);
    const v = (n: string, f: string) => css.getPropertyValue(n).trim() || f;
    const muted = v("--muted", dark ? "#9a9a94" : "#6b6b66");
    const accent = v("--accent", dark ? "#3fb5a3" : "#1f7a6d");
    const down = v("--negative", dark ? "#e5645b" : "#b8372f");
    const grid = dark ? "rgba(255,255,255,0.07)" : "rgba(0,0,0,0.06)";

    const chart = createChart(el, {
      autoSize: true,
      layout: { background: { type: ColorType.Solid, color: "transparent" }, textColor: muted },
      grid: { vertLines: { color: grid }, horzLines: { color: grid } },
      rightPriceScale: { borderColor: grid },
      timeScale: { borderColor: grid },
    });

    const priceFormat = { type: "price" as const, precision, minMove: 1 / 10 ** precision };
    const points = data.map((p) => ({ time: p.time as Time, value: p.value }));

    if (variant === "drawdown") {
      const fill = dark ? "rgba(229,100,91,0.28)" : "rgba(184,55,47,0.22)";
      const s = chart.addSeries(AreaSeries, {
        lineColor: down,
        topColor: fill,
        bottomColor: fill,
        invertFilledArea: true,
        lineWidth: 1,
        priceFormat,
        priceLineVisible: false,
      });
      s.setData(points);
    } else {
      const s = chart.addSeries(LineSeries, {
        color: accent,
        lineWidth: 2,
        priceFormat,
        priceLineVisible: false,
      });
      s.setData(points);
    }

    chart.timeScale().fitContent();
    return () => chart.remove();
  }, [data, variant, precision, resolvedTheme]);

  return <div ref={ref} className="w-full" style={{ height }} />;
}
