"use client";

import { Suspense, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Card } from "@/components/ui/card";
import { Loader } from "@/components/ui/loader";
import { COMPARE_COLORS, CompareChart } from "@/components/chart/compare-chart";
import { strategyLabel } from "@/lib/format";

type Item = {
  id: number;
  strategy: { name: string | null };
  instrument: { symbol: string | null };
  start_date: string;
  end_date: string;
  summary: { total_return: number | null };
};
type Detail = {
  id: number;
  strategy: { name: string | null };
  instrument: { symbol: string | null };
  interval: string;
  start_date: string;
  end_date: string;
  metrics: Record<string, number | null>;
  run: {
    params: Record<string, number>;
    settings: { initial_capital: number; commission_pct: number; slippage_pct: number; position_size: number };
  };
  equity_curve: { t: string; equity: number | null }[];
};
type Run = { detail: Detail; metrics: Record<string, number | null>; riskOk: boolean };
type Load<T> = { status: "loading" } | { status: "error"; message: string } | { status: "ok"; data: T };
type Better = "high" | "low" | null;

async function getJson<T>(path: string): Promise<T> {
  const r = await fetch(path, { headers: { Accept: "application/json" } });
  const body: unknown = await r.json().catch(() => null);
  if (!r.ok) {
    const detail = (body as { detail?: unknown } | null)?.detail;
    throw new Error(typeof detail === "string" ? detail : `Request failed (${r.status})`);
  }
  return body as T;
}

async function loadRun(id: number): Promise<Run> {
  const detail = await getJson<Detail>(`/v1/backtesting/${id}`);
  const risk = await getJson<{ metrics: Record<string, number | null> }>(`/v1/backtesting/${id}/risk`).catch(() => null);
  return { detail, metrics: { ...detail.metrics, ...(risk?.metrics ?? {}) }, riskOk: risk !== null };
}

const isNum = (n: unknown): n is number => typeof n === "number" && Number.isFinite(n);
const pct = (n: number | null | undefined, d = 2) => (isNum(n) ? `${(n * 100).toFixed(d)}%` : "—");
const pct1 = (n: number | null | undefined) => pct(n, 1);
const pct0 = (n: number | null | undefined) => pct(n, 0);
const ratio = (n: number | null | undefined) => (isNum(n) ? n.toFixed(2) : "—");
const count = (n: number | null | undefined) => (isNum(n) ? String(Math.round(n)) : "—");
const money = (n: number | null | undefined) =>
  isNum(n) ? n.toLocaleString("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 }) : "—";

const ROWS: [string, string, (n: number | null | undefined) => string, Better][] = [
  ["total_return", "Total return", pct1, "high"],
  ["buy_and_hold_return", "Buy & hold, same window", pct1, null],
  ["cagr", "CAGR", pct1, "high"],
  ["sharpe_ratio", "Sharpe", ratio, "high"],
  ["sortino_ratio", "Sortino", ratio, "high"],
  ["calmar_ratio", "Calmar", ratio, "high"],
  ["annualized_volatility", "Volatility (ann.)", pct1, "low"],
  ["max_drawdown", "Max drawdown", pct1, "high"],
  ["longest_drawdown_bars", "Longest drawdown (bars)", count, "low"],
  ["var_95", "VaR 95% (1 bar)", pct, "low"],
  ["cvar_95", "CVaR 95%", pct, "low"],
  ["var_99", "VaR 99% (1 bar)", pct, "low"],
  ["cvar_99", "CVaR 99%", pct, "low"],
  ["total_trades", "Trades", count, null],
  ["win_rate", "Win rate", pct0, "high"],
  ["profit_factor", "Profit factor", ratio, "high"],
  ["exposure", "Time in market", pct0, null],
  ["total_fees", "Fees paid", money, null],
  ["final_equity", "Final equity", money, null],
];

function winner(a: number | null | undefined, b: number | null | undefined, better: Better): "a" | "b" | null {
  if (!better || !isNum(a) || !isNum(b) || a === b) return null;
  return (better === "high" ? a > b : a < b) ? "a" : "b";
}

function indexed(curve: Detail["equity_curve"]) {
  const pts = curve.flatMap((p) => (isNum(p.equity) ? [{ t: p.t, equity: p.equity }] : []));
  if (pts.length === 0) return [];
  const base = pts[0].equity;
  return pts.map((p) => ({ time: p.t, value: (p.equity / base) * 100 }));
}

const paramText = (p: Record<string, number>) =>
  Object.keys(p).length === 0 ? "no parameters" : Object.entries(p).map(([k, v]) => `${k} ${v}`).join(", ");

function Picker({
  label, color, items, value, onChange,
}: {
  label: string;
  color: string;
  items: Item[];
  value: number | null;
  onChange: (v: number | null) => void;
}) {
  return (
    <label className="block">
      <span className="mb-1 flex items-center gap-2 text-xs font-medium text-muted">
        <span className="size-2.5 rounded-full" style={{ background: color }} />
        Backtest {label}
      </span>
      <select
        className="w-full rounded-xl border border-border bg-card-muted px-3 py-2.5 text-sm outline-none focus:border-accent"
        value={value ?? ""}
        onChange={(e) => onChange(e.target.value ? Number(e.target.value) : null)}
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
  );
}

function CompareContent() {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const parse = (v: string | null) => (v && /^\d+$/.test(v) ? Number(v) : null);
  const idA = parse(params.get("a"));
  const idB = parse(params.get("b"));

  const [list, setList] = useState<Load<Item[]>>({ status: "loading" });
  const [runs, setRuns] = useState<Load<[Run, Run]> | null>(null);

  useEffect(() => {
    let cancelled = false;
    getJson<{ items: Item[] }>("/v1/backtesting/?status=completed&limit=200")
      .then((d) => !cancelled && setList({ status: "ok", data: d.items }))
      .catch((e: Error) => !cancelled && setList({ status: "error", message: e.message }));
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (idA === null || idB === null || idA === idB) {
      setRuns(null);
      return;
    }
    let cancelled = false;
    setRuns({ status: "loading" });
    Promise.all([loadRun(idA), loadRun(idB)])
      .then((r) => !cancelled && setRuns({ status: "ok", data: r }))
      .catch((e: Error) => !cancelled && setRuns({ status: "error", message: e.message }));
    return () => {
      cancelled = true;
    };
  }, [idA, idB]);

  const items = list.status === "ok" ? list.data : [];

  const setId = (key: "a" | "b", v: number | null) => {
    const q = new URLSearchParams(params.toString());
    if (v === null) q.delete(key);
    else q.set(key, String(v));
    const s = q.toString();
    router.replace(s ? `${pathname}?${s}` : pathname, { scroll: false });
  };

  const loaded = runs?.status === "ok" ? runs.data : null;
  const curveA = useMemo(() => (loaded ? indexed(loaded[0].detail.equity_curve) : []), [loaded]);
  const curveB = useMemo(() => (loaded ? indexed(loaded[1].detail.equity_curve) : []), [loaded]);

  const mismatch: string[] = [];
  if (loaded) {
    const [A, B] = [loaded[0].detail, loaded[1].detail];
    if (A.instrument.symbol !== B.instrument.symbol)
      mismatch.push(`Different instruments (${A.instrument.symbol} vs ${B.instrument.symbol}). Returns are not like-for-like.`);
    if (A.start_date !== B.start_date || A.end_date !== B.end_date)
      mismatch.push("Different date windows. Market conditions differ, so the comparison favours whichever window was easier.");
    if (A.interval !== B.interval) mismatch.push("Different bar intervals. Annualised ratios are not directly comparable.");
    const sa = A.run.settings;
    const sb = B.run.settings;
    if (
      sa.commission_pct !== sb.commission_pct ||
      sa.slippage_pct !== sb.slippage_pct ||
      sa.position_size !== sb.position_size ||
      sa.initial_capital !== sb.initial_capital
    )
      mismatch.push("Different costs, position size or capital between the two runs.");
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-4xl font-semibold tracking-tight">Compare</h1>
        <p className="mt-1 text-sm text-muted">
          Two saved backtests side by side. Pick both yourself. For a fair test, change one thing at a time.
        </p>
      </div>

      <Card variant="white">
        {list.status === "loading" && <Loader label="Loading backtests" className="py-6" />}
        {list.status === "error" && <p className="text-sm text-negative">Could not load backtests: {list.message}</p>}
        {list.status === "ok" && items.length < 2 && (
          <div className="p-6 text-center">
            <p className="font-medium">Need at least two completed backtests</p>
            <p className="mt-1 text-sm text-muted">You have {items.length}. Run another one first.</p>
            <Link href="/backtesting" className="mt-3 inline-block rounded-full bg-ink px-5 py-2 text-sm font-semibold text-ink-foreground">
              Go to Backtesting
            </Link>
          </div>
        )}
        {list.status === "ok" && items.length >= 2 && (
          <div className="grid gap-4 md:grid-cols-2">
            <Picker label="A" color={COMPARE_COLORS.a} items={items} value={idA} onChange={(v) => setId("a", v)} />
            <Picker label="B" color={COMPARE_COLORS.b} items={items} value={idB} onChange={(v) => setId("b", v)} />
          </div>
        )}
      </Card>

      {idA !== null && idA === idB && (
        <Card variant="white" className="p-6 text-center text-sm text-muted">Pick two different backtests.</Card>
      )}
      {list.status === "ok" && items.length >= 2 && !runs && idA !== idB && (
        <Card variant="white" className="p-10 text-center">
          <p className="font-medium">Nothing to compare yet</p>
          <p className="mt-1 text-sm text-muted">Choose backtest A and backtest B.</p>
        </Card>
      )}
      {runs?.status === "loading" && <Card variant="white"><Loader label="Loading both backtests" /></Card>}
      {runs?.status === "error" && (
        <Card variant="white" className="text-sm text-negative">Could not load: {runs.message}</Card>
      )}

      {loaded && (
        <>
          {mismatch.length > 0 && (
            <Card variant="muted" className="space-y-1 p-4 text-xs">
              {mismatch.map((m) => <p key={m}>{m}</p>)}
            </Card>
          )}

          <Card variant="white">
            <h3 className="mb-1 font-semibold">Growth of 100</h3>
            <p className="mb-3 text-xs text-muted">Each curve starts at 100 on its own first bar, so different capital sizes compare fairly.</p>
            <div className="num mb-2 flex flex-wrap gap-4 text-xs">
              {([["A", COMPARE_COLORS.a, loaded[0]], ["B", COMPARE_COLORS.b, loaded[1]]] as const).map(([k, c, r]) => (
                <span key={k} className="flex items-center gap-2">
                  <span className="size-2.5 rounded-full" style={{ background: c }} />
                  {k}: {strategyLabel(r.detail.strategy.name)} on {r.detail.instrument.symbol}
                </span>
              ))}
            </div>
            <CompareChart a={curveA} b={curveB} />
          </Card>

          <Card variant="white">
            <h3 className="mb-3 font-semibold">Metrics</h3>
            <div className="overflow-x-auto">
              <table className="num w-full text-sm">
                <thead className="text-left text-xs text-muted">
                  <tr>
                    <th className="py-2 font-medium">Metric</th>
                    <th className="text-right font-medium" style={{ color: COMPARE_COLORS.a }}>A</th>
                    <th className="text-right font-medium" style={{ color: COMPARE_COLORS.b }}>B</th>
                  </tr>
                </thead>
                <tbody>
                  <tr className="border-t border-border align-top">
                    <td className="py-2 font-sans text-muted">Strategy</td>
                    <td className="py-2 text-right font-sans">{strategyLabel(loaded[0].detail.strategy.name)}</td>
                    <td className="py-2 text-right font-sans">{strategyLabel(loaded[1].detail.strategy.name)}</td>
                  </tr>
                  <tr className="border-t border-border align-top">
                    <td className="py-2 font-sans text-muted">Parameters</td>
                    <td className="py-2 text-right text-xs">{paramText(loaded[0].detail.run.params)}</td>
                    <td className="py-2 text-right text-xs">{paramText(loaded[1].detail.run.params)}</td>
                  </tr>
                  {ROWS.map(([key, label, fmt, better]) => {
                    const a = loaded[0].metrics[key];
                    const b = loaded[1].metrics[key];
                    const w = winner(a, b, better);
                    const cls = (side: "a" | "b") => (w === side ? "font-semibold text-accent" : "");
                    return (
                      <tr key={key} className="border-t border-border">
                        <td className="py-2 font-sans text-muted">{label}</td>
                        <td className={`py-2 text-right ${cls("a")}`}>{fmt(a)}</td>
                        <td className={`py-2 text-right ${cls("b")}`}>{fmt(b)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <p className="mt-3 text-xs text-muted">
              Highlight marks the better value per row, not an overall winner. Win rate or Sharpe from a handful of trades is weak evidence.
              {!(loaded[0].riskOk && loaded[1].riskOk) && " VaR and CVaR are blank for a backtest with too few bars."}
            </p>
          </Card>
        </>
      )}
    </div>
  );
}

export default function ComparePage() {
  return (
    <Suspense fallback={<Card variant="white"><Loader label="Loading" /></Card>}>
      <CompareContent />
    </Suspense>
  );
}
