"use client";

import { useEffect, useRef, useState } from "react";
import { useTheme } from "next-themes";
import {
  AreaSeries,
  CandlestickSeries,
  ColorType,
  CrosshairMode,
  HistogramSeries,
  LineSeries,
  LineStyle,
  createChart,
  type MouseEventParams,
  type Time,
} from "lightweight-charts";
import { bollinger, ema, rsi, sma, type Series } from "@/lib/indicators";

export type Bar = {
  time: string;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number | null;
};

type Props = {
  bars: Bar[];
  chartType: "candles" | "line";
  showSma20: boolean;
  showSma50: boolean;
  showEma20: boolean;
  showBb: boolean;
  showRsi: boolean;
};

const fmt = (n: number) =>
  n.toLocaleString("en-US", { maximumFractionDigits: Math.abs(n) < 10 ? 4 : 2 });

const withAlpha = (c: string, a: string) =>
  c.startsWith("#") && c.length === 7 ? c + a : c;

export function PriceChart({
  bars,
  chartType,
  showSma20,
  showSma50,
  showEma20,
  showBb,
  showRsi,
}: Props) {
  const containerRef = useRef<HTMLDivElement>(null);
  const { resolvedTheme } = useTheme();
  const [hover, setHover] = useState<Bar | null>(null);

  useEffect(() => {
    const el = containerRef.current;
    if (!el || bars.length === 0) return;

    const dark = resolvedTheme === "dark";
    const css = getComputedStyle(document.documentElement);
    const v = (name: string, fallback: string) =>
      css.getPropertyValue(name).trim() || fallback;
    const muted = v("--muted", dark ? "#9a9a94" : "#6b6b66");
    const up = v("--positive", dark ? "#4ec27f" : "#2f7d4f");
    const down = v("--negative", dark ? "#e5645b" : "#b8372f");
    const accent = v("--accent", dark ? "#3fb5a3" : "#1f7a6d");
    const grid = dark ? "rgba(255,255,255,0.07)" : "rgba(0,0,0,0.06)";

    const chart = createChart(el, {
      autoSize: true,
      layout: {
        background: { type: ColorType.Solid, color: "transparent" },
        textColor: muted,
      },
      grid: { vertLines: { color: grid }, horzLines: { color: grid } },
      rightPriceScale: {
        borderColor: grid,
        scaleMargins: { top: 0.06, bottom: 0.22 },
      },
      timeScale: { borderColor: grid },
      crosshair: { mode: CrosshairMode.Normal },
    });

    const closes = bars.map((b) => b.close);
    const lineData = (s: Series) =>
      s.flatMap((val, i) =>
        val === null ? [] : [{ time: bars[i].time as Time, value: val }],
      );

    if (chartType === "candles") {
      const candle = chart.addSeries(CandlestickSeries, {
        upColor: up,
        downColor: down,
        borderUpColor: up,
        borderDownColor: down,
        wickUpColor: up,
        wickDownColor: down,
      });
      candle.setData(
        bars.map((b) => ({
          time: b.time as Time,
          open: b.open,
          high: b.high,
          low: b.low,
          close: b.close,
        })),
      );
    } else {
      const area = chart.addSeries(AreaSeries, {
        lineColor: accent,
        topColor: dark ? "rgba(63,181,163,0.28)" : "rgba(31,122,109,0.25)",
        bottomColor: "rgba(0,0,0,0)",
        lineWidth: 2,
      });
      area.setData(bars.map((b) => ({ time: b.time as Time, value: b.close })));
    }

    const hasVolume = bars.some((b) => (b.volume ?? 0) > 0);
    if (hasVolume) {
      const vol = chart.addSeries(HistogramSeries, {
        priceScaleId: "",
        priceFormat: { type: "volume" },
        lastValueVisible: false,
        priceLineVisible: false,
      });
      vol.priceScale().applyOptions({ scaleMargins: { top: 0.82, bottom: 0 } });
      vol.setData(
        bars.flatMap((b) =>
          b.volume === null
            ? []
            : [
                {
                  time: b.time as Time,
                  value: b.volume,
                  color: withAlpha(b.close >= b.open ? up : down, "66"),
                },
              ],
        ),
      );
    }

    const addLine = (s: Series, color: string, dashed = false) => {
      const line = chart.addSeries(LineSeries, {
        color,
        lineWidth: 1,
        lineStyle: dashed ? LineStyle.Dashed : LineStyle.Solid,
        lastValueVisible: false,
        priceLineVisible: false,
        crosshairMarkerVisible: false,
      });
      line.setData(lineData(s));
    };

    if (showSma20) addLine(sma(closes, 20), accent);
    if (showSma50) addLine(sma(closes, 50), "#c98a1b");
    if (showEma20) addLine(ema(closes, 20), "#7c5cd6");
    if (showBb) {
      const bb = bollinger(closes, 20, 2);
      addLine(bb.upper, muted);
      addLine(bb.mid, muted, true);
      addLine(bb.lower, muted);
    }

    if (showRsi) {
      const rsiSeries = chart.addSeries(
        LineSeries,
        {
          color: "#7c5cd6",
          lineWidth: 1,
          priceFormat: { type: "price", precision: 1, minMove: 0.1 },
          priceLineVisible: false,
        },
        1,
      );
      rsiSeries.setData(lineData(rsi(closes, 14)));
      for (const level of [70, 30]) {
        rsiSeries.createPriceLine({
          price: level,
          color: muted,
          lineStyle: LineStyle.Dashed,
          lineWidth: 1,
          axisLabelVisible: false,
          title: "",
        });
      }
      chart.panes()[1]?.setHeight(130);
    }

    const byTime = new Map(bars.map((b) => [b.time, b]));
    chart.subscribeCrosshairMove((p: MouseEventParams<Time>) => {
      if (!p.time) {
        setHover(null);
        return;
      }
      setHover(byTime.get(String(p.time)) ?? null);
    });

    chart.timeScale().fitContent();
    return () => chart.remove();
  }, [bars, chartType, showSma20, showSma50, showEma20, showBb, showRsi, resolvedTheme]);

  const shown = hover ?? bars[bars.length - 1] ?? null;
  const positive = shown ? shown.close >= shown.open : true;

  return (
    <div>
      {shown && (
        <div className="num mb-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted">
          <span>{shown.time}</span>
          <span>O {fmt(shown.open)}</span>
          <span>H {fmt(shown.high)}</span>
          <span>L {fmt(shown.low)}</span>
          <span className={positive ? "text-positive" : "text-negative"}>
            C {fmt(shown.close)}
          </span>
          {shown.volume !== null && shown.volume > 0 && (
            <span>Vol {shown.volume.toLocaleString("en-US")}</span>
          )}
        </div>
      )}
      <div
        ref={containerRef}
        className="w-full"
        style={{ height: showRsi ? 580 : 440 }}
      />
    </div>
  );
}
