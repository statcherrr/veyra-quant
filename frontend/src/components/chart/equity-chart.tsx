"use client";

import { useEffect, useRef } from "react";
import { useTheme } from "next-themes";
import {
  AreaSeries,
  ColorType,
  LineSeries,
  LineStyle,
  createChart,
  type Time,
} from "lightweight-charts";

type Pt = { time: string; value: number };

export function EquityChart({
  equity,
  benchmark,
  drawdown,
}: {
  equity: Pt[];
  benchmark: Pt[];
  drawdown: Pt[];
}) {
  const ref = useRef<HTMLDivElement>(null);
  const { resolvedTheme } = useTheme();

  useEffect(() => {
    const el = ref.current;
    if (!el || equity.length === 0) return;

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

    const bench = chart.addSeries(LineSeries, {
      color: muted,
      lineWidth: 1,
      lineStyle: LineStyle.Dashed,
      title: "Buy & hold",
      priceLineVisible: false,
    });
    bench.setData(benchmark.map((p) => ({ time: p.time as Time, value: p.value })));

    const strat = chart.addSeries(LineSeries, {
      color: accent,
      lineWidth: 2,
      title: "Strategy",
      priceLineVisible: false,
    });
    strat.setData(equity.map((p) => ({ time: p.time as Time, value: p.value })));

    if (drawdown.length > 0) {
      const dd = chart.addSeries(
        AreaSeries,
        {
          lineColor: down,
          topColor: "rgba(0,0,0,0)",
          bottomColor: dark ? "rgba(229,100,91,0.35)" : "rgba(184,55,47,0.30)",
          invertFilledArea: true,
          lineWidth: 1,
          title: "Drawdown %",
          priceFormat: { type: "price", precision: 1, minMove: 0.1 },
          priceLineVisible: false,
        },
        1,
      );
      dd.setData(drawdown.map((p) => ({ time: p.time as Time, value: p.value })));
      chart.panes()[1]?.setHeight(150);
    }

    chart.timeScale().fitContent();
    return () => chart.remove();
  }, [equity, benchmark, drawdown, resolvedTheme]);

  return <div ref={ref} className="w-full" style={{ height: 560 }} />;
}
