"use client";

import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Card } from "@/components/ui/card";
import { completeOnboardingStep } from "@/lib/onboarding";
import { Loader } from "@/components/ui/loader";
import { SeriesChart } from "@/components/chart/series-chart";
import { strategyLabel } from "@/lib/format";

type BacktestItem = {
  id: number;
  strategy: { name: string | null };
  instrument: { symbol: string | null };
  start_date: string;
  end_date: string;
  summary: { total_return: number | null };
};

type Risk = {
  id: number;
  strategy: { name: string | null };
  instrument: { symbol: string | null };
  interval: string;
  start: string;
  end: string;
  bars: number;
  metrics: Record<string, number | null>;
  drawdown: { t: string; value: number | null }[];
  rolling_vol: { t: string; value: number | null }[];
  rolling_sharpe: { t: string; value: number | null }[];
  rolling_window: number;
  monthly_returns: { year: number; month: number; return: number | null }[];
  trade_analysis: {
    closed_trades: number;
    average_return: number | null;
    median_return: number | null;
    average_holding_bars: number | null;
    median_holding_bars: number | null;
    return_histogram: { lo: number; hi: number; count: number }[];
    holding_histogram: { lo: number; hi: number; count: number }[];
  };
  histogram: { lo: number; hi: number; count: number }[];
  assumptions: string[];
  warnings: string[];
};

type Load<T> =
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "ok"; data: T };

async function getJson<T>(path: string): Promise<T> {
  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), 20000);
  let r: Response;
  try {
    r = await fetch(path, { headers: { Accept: "application/json" }, signal: controller.signal });
  } catch (error) {
    if (controller.signal.aborted) throw new Error("The request timed out after 20 seconds. Check the connection and try again.");
    throw error;
  } finally {
    window.clearTimeout(timeout);
  }
  const body: unknown = await r.json().catch(() => null);
  if (!r.ok) {
    const detail = (body as { detail?: unknown } | null)?.detail;
    throw new Error(typeof detail === "string" ? detail : `Request failed (${r.status})`);
  }
  return body as T;
}

const isNum = (n: unknown): n is number => typeof n === "number" && Number.isFinite(n);
const pct = (n: unknown, d = 2) => (isNum(n) ? `${(n * 100).toFixed(d)}%` : "—");
const pct1 = (n: number | null | undefined) => pct(n, 1);
const pct0 = (n: number | null | undefined) => pct(n, 0);
const ratio = (n: number | null | undefined) => (isNum(n) ? n.toFixed(2) : "—");
const count = (n: number | null | undefined) => (isNum(n) ? String(Math.round(n)) : "—");

const CARDS: [string, string, string, (n: number | null | undefined) => string][] = [
  ["annualized_volatility", "Volatility (ann.)", "Sample std of bar returns, annualised", pct1],
  ["sharpe_ratio", "Sharpe", "Excess return per unit of volatility", ratio],
  ["sortino_ratio", "Sortino", "Excess return per unit of downside risk", ratio],
  ["max_drawdown", "Max drawdown", "Worst peak-to-trough fall", pct1],
  ["calmar_ratio", "Calmar", "CAGR divided by max drawdown", ratio],
  ["longest_drawdown_bars", "Longest drawdown", "Bars spent below a prior peak", count],
  ["var_95", "VaR 95% (1 bar)", "Loss exceeded on 5% of bars", pct],
  ["cvar_95", "CVaR 95%", "Average loss on those worst 5%", pct],
  ["var_99", "VaR 99% (1 bar)", "Loss exceeded on 1% of bars", pct],
  ["cvar_99", "CVaR 99%", "Average loss on those worst 1%", pct],
  ["worst_bar", "Worst bar", "Single worst return", pct],
  ["best_bar", "Best bar", "Single best return", pct],
  ["skew", "Skew", "Negative means a longer left tail", ratio],
  ["excess_kurtosis", "Excess kurtosis", "Above 0 means fatter tails than normal", ratio],
  ["exposure", "Time in market", "Share of bars holding a position", pct0],
  ["current_drawdown", "Current drawdown", "Distance from the latest peak", pct1],
];

function Histogram({ bins, caption = "return per bar" }: { bins: Risk["histogram"]; caption?: string }) {
  if (bins.length === 0) return null;
  const max = Math.max(1, ...bins.map((b) => b.count));
  return (
    <div>
      <div className="flex h-48 items-end gap-0.5">
        {bins.map((b, i) => (
          <div
            key={i}
            className="flex-1"
            style={{ height: `${Math.max(2, (b.count / max) * 100)}%` }}
            title={`${pct(b.lo)} to ${pct(b.hi)}: ${b.count} bars`}
          >
            <div
              className={`h-full w-full rounded-t ${
                b.hi <= 0 ? "bg-negative/70" : b.lo >= 0 ? "bg-positive/70" : "bg-muted/60"
              }`}
            />
          </div>
        ))}
      </div>
      <div className="num mt-2 flex justify-between text-xs text-muted">
        <span>{pct(bins[0].lo)}</span>
        <span>{caption}</span>
        <span>{pct(bins[bins.length - 1].hi)}</span>
      </div>
    </div>
  );
}

function HoldingHistogram({ bins }: { bins: Risk["trade_analysis"]["holding_histogram"] }) {
  if (bins.length === 0) return <p className="text-xs text-muted">Not enough closed trades to show a distribution.</p>;
  const max = Math.max(1, ...bins.map((b) => b.count));
  return (
    <div className="space-y-2">
      {bins.map((bin, index) => (
        <div key={index} className="flex items-center gap-3 text-xs">
          <span className="num w-24 shrink-0 text-muted">{Math.round(bin.lo)}–{Math.round(bin.hi)} bars</span>
          <div className="h-2 flex-1 overflow-hidden rounded-full bg-card-muted">
            <div className="h-full rounded-full bg-accent" style={{ width: `${(bin.count / max) * 100}%` }} />
          </div>
          <span className="num w-7 text-right">{bin.count}</span>
        </div>
      ))}
    </div>
  );
}

function RiskContent() {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const idParam = params.get("id");
  const selectedId = idParam && /^\d+$/.test(idParam) ? Number(idParam) : null;

  const [list, setList] = useState<Load<BacktestItem[]>>({ status: "loading" });
  const [risk, setRisk] = useState<Load<Risk> | null>(null);

  useEffect(() => {
    let cancelled = false;
    getJson<{ items: BacktestItem[] }>("/v1/backtesting/?status=completed&limit=200")
      .then((d) => !cancelled && setList({ status: "ok", data: d.items }))
      .catch((e: Error) => !cancelled && setList({ status: "error", message: e.message }));
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (selectedId === null) {
      setRisk(null);
      return;
    }
    let cancelled = false;
    setRisk({ status: "loading" });
    getJson<Risk>(`/v1/backtesting/${selectedId}/risk`)
      .then((d) => { if (!cancelled) { setRisk({ status: "ok", data: d }); completeOnboardingStep("5"); } })
      .catch((e: Error) => !cancelled && setRisk({ status: "error", message: e.message }));
    return () => {
      cancelled = true;
    };
  }, [selectedId]);

  const items = list.status === "ok" ? list.data : [];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-4xl font-semibold tracking-tight">Risk Analytics</h1>
        <p className="mt-1 text-sm text-muted">
          Risk measured on the real equity curve of a saved backtest. Pick one; nothing is chosen for you.
        </p>
      </div>

      <Card variant="white">
        {list.status === "loading" && <Loader label="Loading backtests" className="py-6" />}
        {list.status === "error" && <p className="text-sm text-negative">Could not load backtests: {list.message}</p>}
        {list.status === "ok" && items.length === 0 && (
          <div className="p-6 text-center">
            <p className="font-medium">No completed backtests yet</p>
            <p className="mt-1 text-sm text-muted">Run one first, then come back here.</p>
            <Link href="/backtesting" className="mt-3 inline-block rounded-full bg-ink px-5 py-2 text-sm font-semibold text-ink-foreground">
              Go to Backtesting
            </Link>
          </div>
        )}
        {list.status === "ok" && items.length > 0 && (
          <label className="block">
            <span className="mb-1 block text-xs font-medium text-muted">Backtest</span>
            <select
              className="w-full rounded-xl border border-border bg-card-muted px-3 py-2.5 text-sm outline-none focus:border-accent"
              value={selectedId ?? ""}
              onChange={(e) => router.replace(e.target.value ? `${pathname}?id=${e.target.value}` : pathname, { scroll: false })}
            >
              <option value="">Select a backtest…</option>
              {items.map((b) => (
                <option key={b.id} value={b.id}>
                  #{b.id} · {strategyLabel(b.strategy.name)} · {b.instrument.symbol} · {b.start_date} → {b.end_date}
                  {isNum(b.summary.total_return) ? ` · ${pct(b.summary.total_return, 1)}` : ""}
                </option>
              ))}
            </select>
          </label>
        )}
      </Card>

      {risk === null && list.status === "ok" && items.length > 0 && (
        <Card variant="white" className="p-10 text-center">
          <p className="font-medium">No backtest selected</p>
          <p className="mt-1 text-sm text-muted">Choose one above to see its risk profile.</p>
        </Card>
      )}

      {risk?.status === "loading" && (
        <Card variant="white"><Loader label="Computing risk metrics" /></Card>
      )}
      {risk?.status === "error" && (
        <Card variant="white" className="text-sm text-negative">Could not compute risk: {risk.message}</Card>
      )}

      {risk?.status === "ok" && (
        <>
          <Card variant="white">
            <h2 className="text-lg font-semibold">
              {strategyLabel(risk.data.strategy.name)} on {risk.data.instrument.symbol}
            </h2>
            <p className="num mb-4 text-xs text-muted">
              {risk.data.start} → {risk.data.end} · {risk.data.bars} bars · {risk.data.interval} · backtest #{risk.data.id}
            </p>
            {risk.data.warnings.map((w) => (
              <p key={w} className="mb-2 rounded-xl bg-card-muted p-3 text-xs">{w}</p>
            ))}
            <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
              {CARDS.map(([key, label, hint, fmt]) => (
                <div key={key} className="rounded-2xl bg-card-muted p-4" title={hint}>
                  <div className="text-xs text-muted">{label}</div>
                  <div className="num mt-1 text-xl font-semibold">{fmt(risk.data.metrics[key])}</div>
                </div>
              ))}
            </div>
          </Card>

          <div className="grid gap-6 xl:grid-cols-2">
            <Card variant="white">
              <h3 className="mb-3 font-semibold">Drawdown (%)</h3>
              <SeriesChart
                variant="drawdown"
                precision={1}
                data={risk.data.drawdown.flatMap((p) => (isNum(p.value) ? [{ time: p.t, value: p.value }] : []))}
              />
            </Card>
            <Card variant="white">
              <h3 className="mb-3 font-semibold">Rolling volatility, {risk.data.rolling_window}-bar window (% ann.)</h3>
              <SeriesChart
                variant="line"
                precision={1}
                data={risk.data.rolling_vol.flatMap((p) => (isNum(p.value) ? [{ time: p.t, value: p.value }] : []))}
              />
            </Card>
          </div>

          <Card variant="white">
            <h3 className="mb-3 font-semibold">Rolling Sharpe ratio</h3>
            <p className="mb-3 text-xs text-muted">{risk.data.rolling_window}-bar rolling Sharpe, annualised using the backtest interval and risk-free rate.</p>
            <SeriesChart
              variant="line"
              precision={2}
              data={risk.data.rolling_sharpe.flatMap((p) => (isNum(p.value) ? [{ time: p.t, value: p.value }] : []))}
            />
          </Card>

          <Card variant="white">
            <h3 className="mb-3 font-semibold">Monthly returns</h3>
            <p className="mb-3 text-xs text-muted">Compounded monthly returns from the saved equity curve. Empty cells mean no observations.</p>
            <div className="overflow-x-auto">
              <table className="num min-w-[680px] w-full text-xs">
                <thead><tr className="text-muted"><th className="py-2 text-left">Year</th>{["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"].map((m) => <th key={m} className="px-1 py-2 text-right">{m}</th>)}</tr></thead>
                <tbody>
                  {Array.from(new Set(risk.data.monthly_returns.map((p) => p.year))).sort((a,b) => a-b).map((year) => (
                    <tr key={year} className="border-t border-border">
                      <th className="py-2 text-left font-medium">{year}</th>
                      {Array.from({ length: 12 }, (_, i) => {
                        const point = risk.data.monthly_returns.find((p) => p.year === year && p.month === i + 1);
                        const value = point?.return;
                        return <td key={i} className="px-1 py-2 text-right">
                          {isNum(value) ? <span className={`inline-block min-w-12 rounded-md px-1.5 py-1 ${value >= 0 ? "bg-positive/15 text-positive" : "bg-negative/15 text-negative"}`}>{pct(value)}</span> : <span className="text-muted">—</span>}
                        </td>;
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>

          <Card variant="white">
            <h3 className="mb-3 font-semibold">Trade and holding-period analysis</h3>
            <p className="mb-3 text-xs text-muted">{risk.data.trade_analysis.closed_trades} closed trades; open positions are excluded from trade-level distributions.</p>
            <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
              {[
                ["Average trade return", pct(risk.data.trade_analysis.average_return)],
                ["Median trade return", pct(risk.data.trade_analysis.median_return)],
                ["Average holding period", isNum(risk.data.trade_analysis.average_holding_bars) ? risk.data.trade_analysis.average_holding_bars.toFixed(1) + " bars" : "—"],
                ["Median holding period", isNum(risk.data.trade_analysis.median_holding_bars) ? risk.data.trade_analysis.median_holding_bars.toFixed(1) + " bars" : "—"],
              ].map(([label, value]) => <div key={label} className="rounded-xl bg-card-muted p-3"><p className="text-xs text-muted">{label}</p><p className="num mt-1 font-semibold">{value}</p></div>)}
            </div>
            <div className="mt-5 grid gap-5 md:grid-cols-2">
              <div><h4 className="mb-2 text-sm font-medium">Closed-trade return distribution</h4><Histogram bins={risk.data.trade_analysis.return_histogram} caption="return per trade" /></div>
              <div><h4 className="mb-2 text-sm font-medium">Holding-period distribution (bars)</h4><HoldingHistogram bins={risk.data.trade_analysis.holding_histogram} /></div>
            </div>
          </Card>

          <Card variant="white">
            <h3 className="mb-3 font-semibold">Return distribution by bar</h3>
            <Histogram bins={risk.data.histogram} />
          </Card>

          <Card variant="white">
            <h3 className="mb-2 font-semibold">How these numbers are calculated</h3>
            <ul className="list-disc space-y-1 pl-5 text-sm text-muted">
              {risk.data.assumptions.map((a) => (
                <li key={a}>{a}</li>
              ))}
            </ul>
          </Card>
        </>
      )}
    </div>
  );
}

export default function RiskAnalyticsPage() {
  return (
    <Suspense fallback={<Card variant="white"><Loader label="Loading" /></Card>}>
      <RiskContent />
    </Suspense>
  );
}
