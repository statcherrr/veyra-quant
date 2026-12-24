"use client";

import { useEffect, useMemo, useState } from "react";
import { Play } from "lucide-react";
import { Card } from "@/components/ui/card";
import { completeOnboardingStep } from "@/lib/onboarding";
import { Loader } from "@/components/ui/loader";
import { strategyLabel } from "@/lib/format";
import { EquityChart } from "@/components/chart/equity-chart";

type StrategyInfo = {
  id: number;
  name: string;
  description: string | null;
  params: Record<string, number>;
};
type Instrument = { id: number; symbol: string; name: string };
type Metrics = Record<string, number | null | Record<string, unknown>>;
type Trade = {
  id: string;
  entry_date: string;
  exit_date: string | null;
  entry_price: number | null;
  exit_price: number | null;
  quantity: number | null;
  pnl: number | null;
  return_pct: number | null;
  fees: number | null;
  bars_held: number;
  open: boolean;
};
type EquityPoint = { t: string; equity: number | null; drawdown: number | null };
type Result = {
  id: number;
  status: string;
  strategy: { name: string | null };
  instrument: { symbol: string | null };
  metrics: Metrics;
  equity_curve: EquityPoint[];
  trades: Trade[];
  run: {
    params: Record<string, number>;
    bars: number;
    start: string;
    end: string;
    data_source: string;
    data_fetched_at: string | null;
    warnings: string[];
    benchmark: { t: string; equity: number }[];
    benchmark_note: string;
  };
};

const isNum = (n: unknown): n is number => typeof n === "number" && Number.isFinite(n);
const pct = (n: unknown, d = 1) => (isNum(n) ? `${(n * 100).toFixed(d)}%` : "—");
const money = (n: unknown) =>
  isNum(n) ? n.toLocaleString("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 }) : "—";
const ratio = (n: unknown) => (isNum(n) ? n.toFixed(2) : "—");
const px = (n: unknown) => (isNum(n) ? n.toLocaleString("en-US", { maximumFractionDigits: 2 }) : "—");

async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), 20000);
  let r: Response;
  try {
    r = await fetch(path, { headers: { Accept: "application/json", "Content-Type": "application/json" }, ...init, signal: init?.signal ?? controller.signal });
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

function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1 block text-xs font-medium text-muted">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-[11px] text-muted">{hint}</span>}
    </label>
  );
}

const inputCls =
  "num w-full rounded-xl border border-border bg-card-muted px-3 py-2 text-sm outline-none focus:border-accent";

function Stat({ label, value, tone }: { label: string; value: string; tone?: "pos" | "neg" }) {
  return (
    <div className="rounded-2xl bg-card-muted p-4">
      <div className="text-xs text-muted">{label}</div>
      <div className={`num mt-1 text-xl font-semibold ${tone === "pos" ? "text-positive" : tone === "neg" ? "text-negative" : ""}`}>
        {value}
      </div>
    </div>
  );
}

type ValidationResult = { split_date: string; in_sample: Result; out_of_sample: Result; interpretation: string };

export default function BacktestingPage() {
  const [strategies, setStrategies] = useState<StrategyInfo[]>([]);
  const [instruments, setInstruments] = useState<Instrument[]>([]);
  const [boot, setBoot] = useState<{ loading: boolean; error: string | null }>({ loading: true, error: null });

  const [strategyId, setStrategyId] = useState<number | null>(null);
  const [instrumentId, setInstrumentId] = useState<number | null>(null);
  const [interval, setIntervalV] = useState("1d");
  const [start, setStart] = useState("");
  const [end, setEnd] = useState("");
  const [todayDate, setTodayDate] = useState("");
  const [capital, setCapital] = useState("100000");
  const [commission, setCommission] = useState("0.10");
  const [slippage, setSlippage] = useState("0.05");
  const [positionSize, setPositionSize] = useState("100");
  const [riskFree, setRiskFree] = useState("0");
  const [params, setParams] = useState<Record<string, string>>({});

  const [running, setRunning] = useState(false);
  const [runError, setRunError] = useState<string | null>(null);
  const [result, setResult] = useState<Result | null>(null);
  const [validation, setValidation] = useState<ValidationResult | null>(null);
  const [validationRunning, setValidationRunning] = useState(false);

  useEffect(() => {
    const now = new Date();
    const currentDate = now.toISOString().slice(0, 10);
    const twoYearsAgo = new Date(now);
    twoYearsAgo.setFullYear(twoYearsAgo.getFullYear() - 2);
    setTodayDate(currentDate);
    setStart(twoYearsAgo.toISOString().slice(0, 10));
    setEnd(currentDate);
  }, []);

  useEffect(() => {
    let cancelled = false;
    Promise.all([
      api<{ items: StrategyInfo[] }>("/v1/backtesting/strategy-params"),
      api<{ items?: Instrument[] } | Instrument[]>("/v1/markets/"),
    ])
      .then(([s, m]) => {
        if (cancelled) return;
        const inst = Array.isArray(m) ? m : (m.items ?? []);
        setStrategies(s.items);
        setInstruments(inst);
        const query = new URLSearchParams(window.location.search);
        const requestedStrategy = query.get("strategy");
        const requestedSymbol = query.get("symbol");
        setStrategyId(s.items.find((item) => item.name === requestedStrategy)?.id ?? s.items[0]?.id ?? null);
        setInstrumentId(inst.find((item) => item.symbol === requestedSymbol)?.id ?? inst[0]?.id ?? null);
        setBoot({ loading: false, error: null });
      })
      .catch((e: Error) => !cancelled && setBoot({ loading: false, error: e.message }));
    return () => {
      cancelled = true;
    };
  }, []);

  const strategy = useMemo(() => strategies.find((s) => s.id === strategyId) ?? null, [strategies, strategyId]);

  useEffect(() => {
    if (!strategy) return;
    setParams(Object.fromEntries(Object.entries(strategy.params).map(([k, v]) => [k, String(v)])));
  }, [strategy]);

  async function run() {
    if (!strategy || instrumentId === null) return;
    setRunning(true);
    setRunError(null);
    try {
      const numericParams: Record<string, number> = {};
      for (const [k, v] of Object.entries(params)) {
        const n = Number(v);
        if (v.trim() === "" || !Number.isFinite(n)) throw new Error(`Parameter "${k}" must be a number`);
        numericParams[k] = n;
      }
      const num = (v: string, name: string) => {
        const n = Number(v);
        if (v.trim() === "" || !Number.isFinite(n)) throw new Error(`${name} must be a number`);
        return n;
      };
      const body = {
        strategy_id: strategy.id,
        instrument_id: instrumentId,
        interval,
        start_date: start,
        end_date: end,
        params: numericParams,
        initial_capital: num(capital, "Initial capital"),
        commission_pct: num(commission, "Commission") / 100,
        slippage_pct: num(slippage, "Slippage") / 100,
        position_size: num(positionSize, "Position size") / 100,
        risk_free_rate: num(riskFree, "Risk-free rate") / 100,
      };
      setResult(await api<Result>("/v1/backtesting/run", { method: "POST", body: JSON.stringify(body) }));
      completeOnboardingStep("4");
    } catch (e) {
      setRunError((e as Error).message);
    } finally {
      setRunning(false);
    }
  }

  async function runValidation() {
    if (!strategy || instrumentId === null) return;
    setValidationRunning(true);
    setRunError(null);
    setValidation(null);
    try {
      const numericParams: Record<string, number> = {};
      for (const [k, v] of Object.entries(params)) {
        const n = Number(v);
        if (v.trim() === "" || !Number.isFinite(n)) throw new Error(`Parameter "${k}" must be a number`);
        numericParams[k] = n;
      }
      const num = (v: string, name: string) => {
        const n = Number(v);
        if (v.trim() === "" || !Number.isFinite(n)) throw new Error(`${name} must be a number`);
        return n;
      };
      const body = {
        strategy_id: strategy.id,
        instrument_id: instrumentId,
        interval,
        start_date: start,
        end_date: end,
        params: numericParams,
        initial_capital: num(capital, "Initial capital"),
        commission_pct: num(commission, "Commission") / 100,
        slippage_pct: num(slippage, "Slippage") / 100,
        position_size: num(positionSize, "Position size") / 100,
        risk_free_rate: num(riskFree, "Risk-free rate") / 100,
        train_fraction: 0.7,
      };
      setValidation(await api<ValidationResult>("/v1/backtesting/validate", { method: "POST", body: JSON.stringify(body) }));
    } catch (e) {
      setRunError((e as Error).message);
    } finally {
      setValidationRunning(false);
    }
  }

  const m = result?.metrics ?? {};
  const alpha = isNum(m.total_return) && isNum(m.buy_and_hold_return) ? m.total_return - m.buy_and_hold_return : null;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-4xl font-semibold tracking-tight">Backtesting</h1>
        <p className="mt-1 text-sm text-muted">
          Signals use data up to each bar&apos;s close and fill at the next bar&apos;s open. Costs apply on every entry and exit.
        </p>
      </div>

      {boot.loading && (
        <Card variant="white"><Loader label="Loading setup" /></Card>
      )}
      {boot.error && (
        <Card variant="white" className="text-sm text-negative">Could not load setup data: {boot.error}</Card>
      )}

      {!boot.loading && !boot.error && (
        <div className="grid gap-6 xl:grid-cols-[380px_1fr]">
          <Card variant="white" className="space-y-4 self-start">
            <h2 className="text-lg font-semibold">Configuration</h2>

            {instruments.length === 0 ? (
              <div className="rounded-2xl bg-card-muted p-4 text-sm">
                <p className="font-medium">Add an instrument to begin</p>
                <p className="mt-1 text-xs text-muted">Backtesting needs a real instrument and historical price data. Add one in Markets, then return here.</p>
                <a href="/markets" className="mt-3 inline-flex rounded-full bg-ink px-4 py-2 text-xs font-semibold text-ink-foreground">Open Markets</a>
              </div>
            ) : (
              <Field label="Instrument">
                <select className={inputCls} value={instrumentId ?? ""} onChange={(e) => setInstrumentId(Number(e.target.value))}>
                  {instruments.map((i) => (
                    <option key={i.id} value={i.id}>{i.symbol} — {i.name}</option>
                  ))}
                </select>
              </Field>
            )}

            <Field label="Strategy" hint={strategy?.description ?? undefined}>
              <select className={inputCls} value={strategyId ?? ""} onChange={(e) => setStrategyId(Number(e.target.value))}>
                {strategies.map((s) => (
                  <option key={s.id} value={s.id}>{strategyLabel(s.name)}</option>
                ))}
              </select>
            </Field>

            {strategy && Object.keys(params).length > 0 && (
              <div className="grid grid-cols-2 gap-3 rounded-2xl border border-border p-3">
                {Object.keys(strategy.params).map((k) => (
                  <Field key={k} label={k.replace(/_/g, " ")} hint={`default ${strategy.params[k]}`}>
                    <input className={inputCls} value={params[k] ?? ""} onChange={(e) => setParams((p) => ({ ...p, [k]: e.target.value }))} />
                  </Field>
                ))}
              </div>
            )}
            {strategy && Object.keys(strategy.params).length === 0 && (
              <p className="text-xs text-muted">This strategy has no parameters.</p>
            )}

            <div className="grid grid-cols-2 gap-3">
              <Field label="Start"><input type="date" className={inputCls} value={start} max={end} onChange={(e) => setStart(e.target.value)} /></Field>
              <Field label="End"><input type="date" className={inputCls} value={end} max={todayDate} onChange={(e) => setEnd(e.target.value)} /></Field>
            </div>

            <Field label="Bar interval">
              <select className={inputCls} value={interval} onChange={(e) => setIntervalV(e.target.value)}>
                <option value="1d">Daily</option>
                <option value="1wk">Weekly</option>
                <option value="1mo">Monthly</option>
              </select>
            </Field>

            <div className="grid grid-cols-2 gap-3">
              <Field label="Initial capital ($)"><input className={inputCls} value={capital} onChange={(e) => setCapital(e.target.value)} /></Field>
              <Field label="Position size (%)" hint="of cash per entry"><input className={inputCls} value={positionSize} onChange={(e) => setPositionSize(e.target.value)} /></Field>
              <Field label="Commission (%)" hint="per side"><input className={inputCls} value={commission} onChange={(e) => setCommission(e.target.value)} /></Field>
              <Field label="Slippage (%)" hint="per side"><input className={inputCls} value={slippage} onChange={(e) => setSlippage(e.target.value)} /></Field>
              <Field label="Risk-free rate (%)" hint="annual, for Sharpe/Sortino"><input className={inputCls} value={riskFree} onChange={(e) => setRiskFree(e.target.value)} /></Field>
            </div>

            <button
              onClick={run}
              disabled={running || validationRunning || !strategy || instrumentId === null}
              className="flex w-full items-center justify-center gap-2 rounded-full bg-ink px-5 py-3 text-sm font-semibold text-ink-foreground transition hover:opacity-90 disabled:opacity-50"
            >
              <Play className="size-4" />
              {running ? "Running…" : "Run backtest"}
            </button>
            <button
              onClick={runValidation}
              disabled={running || validationRunning || !strategy || instrumentId === null || !start || !end}
              className="flex w-full items-center justify-center gap-2 rounded-full border border-border px-5 py-3 text-sm font-semibold transition hover:bg-card-muted disabled:opacity-50"
            >
              {validationRunning ? "Testing holdout…" : "Run 70/30 out-of-sample test"}
            </button>
            <p className="text-xs text-muted">Uses the same fixed parameters on an earlier 70% window and a later 30% holdout. Both segments are saved as separate backtests.</p>
            {runError && <p className="rounded-2xl bg-negative/10 p-3 text-sm text-negative">{runError}</p>}
          </Card>

          <div className="space-y-6">
            {validationRunning && <Card variant="white"><Loader label="Running in-sample and out-of-sample windows" /></Card>}
            {validation && (
              <Card variant="white" className="space-y-4">
                <div>
                  <h2 className="text-lg font-semibold">Chronological holdout validation</h2>
                  <p className="text-xs text-muted">Split at {validation.split_date}. Same parameters; no parameter fitting is performed by this test.</p>
                </div>
                <div className="grid gap-3 md:grid-cols-2">
                  {([["In-sample", validation.in_sample], ["Out-of-sample", validation.out_of_sample]] as const).map(([label, segment]) => (
                    <div key={label} className="rounded-2xl bg-card-muted p-4">
                      <p className="text-sm font-semibold">{label}</p>
                      <p className="num mt-1 text-xs text-muted">{segment.run.start} → {segment.run.end} · {segment.run.bars} bars · backtest #{segment.id}</p>
                      <div className="mt-3 grid grid-cols-3 gap-2 text-sm">
                        <div><p className="text-xs text-muted">Return</p><p className="num font-semibold">{pct(segment.metrics.total_return)}</p></div>
                        <div><p className="text-xs text-muted">Sharpe</p><p className="num font-semibold">{ratio(segment.metrics.sharpe_ratio)}</p></div>
                        <div><p className="text-xs text-muted">Max DD</p><p className="num font-semibold">{pct(segment.metrics.max_drawdown)}</p></div>
                      </div>
                    </div>
                  ))}
                </div>
                <p className="text-xs leading-relaxed text-muted">{validation.interpretation}</p>
                <p className="text-xs text-muted">This is one holdout evaluation, not walk-forward optimization. A single split does not remove selection bias or guarantee future performance.</p>
              </Card>
            )}
            {!result && !running && (
              <Card variant="white" className="p-10 text-center">
                <p className="font-medium">No results yet</p>
                <p className="mt-1 text-sm text-muted">Choose an instrument and strategy, then run a backtest. Results are saved and appear in Risk Analytics.</p>
              </Card>
            )}
            {running && (
              <Card variant="white"><Loader label="Running backtest" /></Card>
            )}

            {result && !running && (
              <>
                <Card variant="white">
                  <div className="mb-4 flex flex-wrap items-end justify-between gap-2">
                    <div>
                      <h2 className="text-lg font-semibold">{strategyLabel(result.strategy.name)} on {result.instrument.symbol}</h2>
                      <p className="num text-xs text-muted">
                        {result.run.start} → {result.run.end} · {result.run.bars} bars · data: {result.run.data_source} · saved as backtest #{result.id}
                      </p>
                    </div>
                  </div>
                  {result.run.warnings.map((w) => (
                    <p key={w} className="mb-2 rounded-xl bg-card-muted p-3 text-xs">{w}</p>
                  ))}
                  <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
                    <Stat label="Total return" value={pct(m.total_return)} tone={isNum(m.total_return) ? (m.total_return >= 0 ? "pos" : "neg") : undefined} />
                    <Stat label="Buy & hold" value={pct(m.buy_and_hold_return)} />
                    <Stat label="vs buy & hold" value={alpha === null ? "—" : `${alpha >= 0 ? "+" : ""}${(alpha * 100).toFixed(1)} pts`} tone={alpha === null ? undefined : alpha >= 0 ? "pos" : "neg"} />
                    <Stat label="CAGR" value={pct(m.cagr)} />
                    <Stat label="Sharpe" value={ratio(m.sharpe_ratio)} />
                    <Stat label="Sortino" value={ratio(m.sortino_ratio)} />
                    <Stat label="Max drawdown" value={pct(m.max_drawdown)} tone="neg" />
                    <Stat label="Volatility (ann.)" value={pct(m.annualized_volatility)} />
                    <Stat label="Trades" value={String(m.total_trades ?? "—")} />
                    <Stat label="Win rate" value={pct(m.win_rate, 0)} />
                    <Stat label="Profit factor" value={ratio(m.profit_factor)} />
                    <Stat label="Time in market" value={pct(m.exposure, 0)} />
                  </div>
                  <p className="num mt-3 text-xs text-muted">
                    Final equity {money(m.final_equity)} · fees {money(m.total_fees)} · slippage cost {money(m.total_slippage_cost)}
                  </p>
                </Card>

                <Card variant="white">
                  <h3 className="mb-1 font-semibold">Equity curve</h3>
                  <p className="mb-3 text-xs text-muted">{result.run.benchmark_note}</p>
                  <EquityChart
                    equity={result.equity_curve.flatMap((p) => (isNum(p.equity) ? [{ time: p.t, value: p.equity }] : []))}
                    benchmark={result.run.benchmark.map((p) => ({ time: p.t, value: p.equity }))}
                    drawdown={result.equity_curve.flatMap((p) => (isNum(p.drawdown) ? [{ time: p.t, value: p.drawdown * 100 }] : []))}
                  />
                </Card>

                <Card variant="white">
                  <h3 className="mb-3 font-semibold">Trades ({result.trades.length})</h3>
                  {result.trades.length === 0 ? (
                    <p className="text-sm text-muted">The strategy never entered a position in this window.</p>
                  ) : (
                    <div className="max-h-[420px] overflow-auto">
                      <table className="num w-full text-sm">
                        <thead className="sticky top-0 bg-card text-left text-xs text-muted">
                          <tr>
                            <th className="py-2 pr-3 font-medium">Entry</th>
                            <th className="pr-3 font-medium">Exit</th>
                            <th className="pr-3 text-right font-medium">Entry px</th>
                            <th className="pr-3 text-right font-medium">Exit px</th>
                            <th className="pr-3 text-right font-medium">Qty</th>
                            <th className="pr-3 text-right font-medium">P&amp;L</th>
                            <th className="pr-3 text-right font-medium">Return</th>
                            <th className="text-right font-medium">Bars</th>
                          </tr>
                        </thead>
                        <tbody>
                          {result.trades.map((t) => (
                            <tr key={t.id} className="border-t border-border">
                              <td className="py-2 pr-3">{t.entry_date}</td>
                              <td className="pr-3">{t.open ? <span className="text-muted">open</span> : t.exit_date}</td>
                              <td className="pr-3 text-right">{px(t.entry_price)}</td>
                              <td className="pr-3 text-right">{px(t.exit_price)}</td>
                              <td className="pr-3 text-right">{px(t.quantity)}</td>
                              <td className={`pr-3 text-right ${isNum(t.pnl) && t.pnl < 0 ? "text-negative" : "text-positive"}`}>{money(t.pnl)}</td>
                              <td className="pr-3 text-right">{pct(t.return_pct)}</td>
                              <td className="text-right">{t.bars_held}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </Card>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
