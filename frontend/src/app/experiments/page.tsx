"use client";

import { Suspense, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Play } from "lucide-react";
import { Card } from "@/components/ui/card";
import { completeOnboardingStep } from "@/lib/onboarding";
import { Loader } from "@/components/ui/loader";
import { MultiChart, type Line } from "@/components/chart/multi-chart";
import { strategyLabel } from "@/lib/format";

type StrategyInfo = { id: number; name: string; description: string | null; params: Record<string, number> };
type Instrument = { id: number; symbol: string; name: string };
type ExpItem = {
  id: number;
  name: string;
  instrument: { symbol: string | null };
  start_date: string;
  end_date: string;
  variant_count: number;
};
type Variant = {
  label: string;
  strategy_id: number;
  params: Record<string, number>;
  backtest_id: number | null;
  error: string | null;
  metrics: Record<string, number | null> | null;
  curve: { t: string; v: number }[];
};
type Experiment = {
  id: number;
  name: string;
  instrument: { id: number; symbol: string | null };
  interval: string;
  start_date: string;
  end_date: string;
  settings: Record<string, number>;
  variants: Variant[];
  benchmark: { t: string; v: number }[];
};
type Load<T> = { status: "loading" } | { status: "error"; message: string } | { status: "ok"; data: T };
type VariantIn = { strategy_id: number; params: Record<string, number>; label: string };

const PALETTE = ["#1f7a6d", "#c98a1b", "#7c5cd6", "#b8372f", "#2f7d4f", "#3b82c4"];
const SORTS: { key: string; label: string; better: "high" | "low" }[] = [
  { key: "sharpe_ratio", label: "Sharpe", better: "high" },
  { key: "total_return", label: "Total return", better: "high" },
  { key: "cagr", label: "CAGR", better: "high" },
  { key: "sortino_ratio", label: "Sortino", better: "high" },
  { key: "calmar_ratio", label: "Calmar", better: "high" },
  { key: "max_drawdown", label: "Max drawdown", better: "high" },
  { key: "annualized_volatility", label: "Volatility", better: "low" },
];

const isNum = (n: unknown): n is number => typeof n === "number" && Number.isFinite(n);
const pct = (n: number | null | undefined, d = 1) => (isNum(n) ? `${(n * 100).toFixed(d)}%` : "—");
const ratio = (n: number | null | undefined) => (isNum(n) ? n.toFixed(2) : "—");
const money = (n: number | undefined) =>
  isNum(n) ? n.toLocaleString("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 }) : "—";
const today = () => new Date().toISOString().slice(0, 10);
const yearsAgo = (y: number) => {
  const d = new Date();
  d.setFullYear(d.getFullYear() - y);
  return d.toISOString().slice(0, 10);
};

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

function ExperimentsContent() {
  const router = useRouter();
  const pathname = usePathname();
  const search = useSearchParams();
  const idParam = search.get("id");
  const selectedId = idParam && /^\d+$/.test(idParam) ? Number(idParam) : null;

  const [strategies, setStrategies] = useState<StrategyInfo[]>([]);
  const [instruments, setInstruments] = useState<Instrument[]>([]);
  const [boot, setBoot] = useState<{ loading: boolean; error: string | null }>({ loading: true, error: null });
  const [list, setList] = useState<ExpItem[]>([]);
  const [listKey, setListKey] = useState(0);

  const [mode, setMode] = useState<"all" | "sweep">("all");
  const [name, setName] = useState("");
  const [instrumentId, setInstrumentId] = useState<number | null>(null);
  const [interval, setIntervalV] = useState("1d");
  const [start, setStart] = useState(yearsAgo(2));
  const [end, setEnd] = useState(today());
  const [capital, setCapital] = useState("100000");
  const [commission, setCommission] = useState("0.10");
  const [slippage, setSlippage] = useState("0.05");
  const [riskFree, setRiskFree] = useState("0");
  const [sweepStrategyId, setSweepStrategyId] = useState<number | null>(null);
  const [sweepParam, setSweepParam] = useState("");
  const [sweepValues, setSweepValues] = useState("");

  const [running, setRunning] = useState(false);
  const [runError, setRunError] = useState<string | null>(null);
  const [exp, setExp] = useState<Load<Experiment> | null>(null);
  const [sortKey, setSortKey] = useState("sharpe_ratio");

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
        setInstrumentId(inst[0]?.id ?? null);
        const first = s.items.find((x) => Object.keys(x.params).length > 0);
        setSweepStrategyId(first?.id ?? null);
        setBoot({ loading: false, error: null });
      })
      .catch((e: Error) => !cancelled && setBoot({ loading: false, error: e.message }));
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    api<{ items: ExpItem[] }>("/v1/backtesting/experiments")
      .then((d) => !cancelled && setList(d.items))
      .catch(() => !cancelled && setList([]));
    return () => {
      cancelled = true;
    };
  }, [listKey]);

  useEffect(() => {
    if (selectedId === null) {
      setExp(null);
      return;
    }
    let cancelled = false;
    setExp({ status: "loading" });
    api<Experiment>(`/v1/backtesting/experiments/${selectedId}`)
      .then((d) => !cancelled && setExp({ status: "ok", data: d }))
      .catch((e: Error) => !cancelled && setExp({ status: "error", message: e.message }));
    return () => {
      cancelled = true;
    };
  }, [selectedId]);

  const sweepable = useMemo(() => strategies.filter((s) => Object.keys(s.params).length > 0), [strategies]);
  const sweepStrategy = sweepable.find((s) => s.id === sweepStrategyId) ?? null;

  useEffect(() => {
    if (!sweepStrategy) return;
    setSweepParam((p) => (p in sweepStrategy.params ? p : Object.keys(sweepStrategy.params)[0]));
  }, [sweepStrategy]);

  useEffect(() => {
    if (!sweepStrategy || !sweepParam) return;
    const d = sweepStrategy.params[sweepParam];
    if (!isNum(d)) return;
    const vals = [0.5, 1, 1.5, 2].map((m) => (Number.isInteger(d) ? Math.max(1, Math.round(d * m)) : Number((d * m).toFixed(2))));
    setSweepValues([...new Set(vals)].join(", "));
  }, [sweepStrategy, sweepParam]);

  const symbol = instruments.find((i) => i.id === instrumentId)?.symbol ?? "";
  const autoName = `${symbol} ${mode === "all" ? "strategy comparison" : "parameter sweep"}`.trim();

  function buildVariants(): VariantIn[] {
    if (mode === "all") {
      return strategies
        .filter((s) => s.name !== "buy_hold")
        .map((s) => ({ strategy_id: s.id, params: {}, label: strategyLabel(s.name) }));
    }
    if (!sweepStrategy || !sweepParam) throw new Error("Pick a strategy and a parameter to sweep");
    const nums = sweepValues.split(",").map((v) => v.trim()).filter((v) => v !== "").map(Number);
    if (nums.some((n) => !Number.isFinite(n))) throw new Error("Sweep values must be numbers separated by commas");
    const unique = [...new Set(nums)];
    if (unique.length < 2) throw new Error("Give at least two different values");
    if (unique.length > 20) throw new Error("At most 20 values");
    return unique.map((v) => ({
      strategy_id: sweepStrategy.id,
      params: { [sweepParam]: v },
      label: `${strategyLabel(sweepStrategy.name)} (${sweepParam.replace(/_/g, " ")} ${v})`,
    }));
  }

  async function run() {
    if (instrumentId === null) return;
    setRunError(null);
    try {
      const num = (v: string, label: string) => {
        const n = Number(v);
        if (v.trim() === "" || !Number.isFinite(n)) throw new Error(`${label} must be a number`);
        return n;
      };
      const variants = buildVariants();
      const body = {
        name: name.trim() || autoName,
        instrument_id: instrumentId,
        interval,
        start_date: start,
        end_date: end,
        initial_capital: num(capital, "Initial capital"),
        commission_pct: num(commission, "Commission") / 100,
        slippage_pct: num(slippage, "Slippage") / 100,
        position_size: 1,
        risk_free_rate: num(riskFree, "Risk-free rate") / 100,
        variants,
      };
      setRunning(true);
      const res = await api<Experiment>("/v1/backtesting/experiments", { method: "POST", body: JSON.stringify(body) });
      completeOnboardingStep("7");
      setListKey((k) => k + 1);
      router.replace(`${pathname}?id=${res.id}`, { scroll: false });
    } catch (e) {
      setRunError((e as Error).message);
    } finally {
      setRunning(false);
    }
  }

  const data = exp?.status === "ok" ? exp.data : null;

  const ranked = useMemo(() => {
    if (!data) return [];
    const s = SORTS.find((x) => x.key === sortKey) ?? SORTS[0];
    return data.variants
      .filter((v) => v.metrics)
      .sort((a, b) => {
        const x = a.metrics?.[s.key];
        const y = b.metrics?.[s.key];
        if (!isNum(x) && !isNum(y)) return 0;
        if (!isNum(x)) return 1;
        if (!isNum(y)) return -1;
        return s.better === "high" ? y - x : x - y;
      });
  }, [data, sortKey]);

  const failed = data ? data.variants.filter((v) => !v.metrics) : [];
  const bh = ranked.find((v) => isNum(v.metrics?.buy_and_hold_return))?.metrics?.buy_and_hold_return ?? null;
  const beat = isNum(bh) ? ranked.filter((v) => isNum(v.metrics?.total_return) && (v.metrics?.total_return as number) > bh).length : null;

  const lines: Line[] = useMemo(() => {
    const out: Line[] = ranked.slice(0, PALETTE.length).map((v, i) => ({
      name: v.label,
      color: PALETTE[i],
      data: v.curve.map((p) => ({ time: p.t, value: p.v })),
    }));
    if (data && data.benchmark.length > 0) {
      out.push({ name: "Buy & hold", color: "#8a8a85", dashed: true, data: data.benchmark.map((p) => ({ time: p.t, value: p.v })) });
    }
    return out;
  }, [ranked, data]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-4xl font-semibold tracking-tight">Experiments</h1>
        <p className="mt-1 text-sm text-muted">
          Run several strategies or parameter values on the same instrument and window, then rank them. Each variant is a real backtest.
        </p>
      </div>

      {boot.loading && <Card variant="white"><Loader label="Loading setup" /></Card>}
      {boot.error && <Card variant="white" className="text-sm text-negative">Could not load setup data: {boot.error}</Card>}

      {!boot.loading && !boot.error && (
        <div className="grid gap-6 xl:grid-cols-[380px_1fr]">
          <Card variant="white" className="space-y-4 self-start">
            <h2 className="text-lg font-semibold">New experiment</h2>

            <div className="inline-flex rounded-full bg-card-muted p-1">
              {([["all", "All strategies"], ["sweep", "Sweep a parameter"]] as const).map(([k, label]) => (
                <button
                  key={k}
                  onClick={() => setMode(k)}
                  className={`rounded-full px-3 py-1 text-xs font-medium transition ${mode === k ? "bg-ink text-ink-foreground" : "text-foreground/70 hover:text-foreground"}`}
                >
                  {label}
                </button>
              ))}
            </div>
            <p className="text-xs text-muted">
              {mode === "all"
                ? "Runs every strategy with default parameters. Buy and Hold is the grey baseline."
                : "Runs one strategy several times, changing one parameter. Other parameters stay at their defaults."}
            </p>

            <Field label="Name"><input className={inputCls} value={name} placeholder={autoName} onChange={(e) => setName(e.target.value)} /></Field>

            {instruments.length === 0 ? (
              <div className="rounded-2xl bg-card-muted p-4 text-sm">
                <p className="font-medium">Add an instrument to begin</p>
                <p className="mt-1 text-xs text-muted">Experiments compare real backtests. Add an instrument in Markets before running a comparison.</p>
                <Link href="/markets" className="mt-3 inline-flex rounded-full bg-ink px-4 py-2 text-xs font-semibold text-ink-foreground">Open Markets</Link>
              </div>
            ) : (
              <Field label="Instrument">
                <select className={inputCls} value={instrumentId ?? ""} onChange={(e) => setInstrumentId(Number(e.target.value))}>
                  {instruments.map((i) => <option key={i.id} value={i.id}>{i.symbol} — {i.name}</option>)}
                </select>
              </Field>
            )}

            {mode === "sweep" && sweepStrategy && (
              <div className="space-y-3 rounded-2xl border border-border p-3">
                <Field label="Strategy">
                  <select className={inputCls} value={sweepStrategyId ?? ""} onChange={(e) => setSweepStrategyId(Number(e.target.value))}>
                    {sweepable.map((s) => <option key={s.id} value={s.id}>{strategyLabel(s.name)}</option>)}
                  </select>
                </Field>
                <Field label="Parameter" hint={`default ${sweepStrategy.params[sweepParam] ?? ""}`}>
                  <select className={inputCls} value={sweepParam} onChange={(e) => setSweepParam(e.target.value)}>
                    {Object.keys(sweepStrategy.params).map((k) => <option key={k} value={k}>{k.replace(/_/g, " ")}</option>)}
                  </select>
                </Field>
                <Field label="Values" hint="2 to 20 numbers, comma separated">
                  <input className={inputCls} value={sweepValues} onChange={(e) => setSweepValues(e.target.value)} />
                </Field>
              </div>
            )}

            <div className="grid grid-cols-2 gap-3">
              <Field label="Start"><input type="date" className={inputCls} value={start} max={end} onChange={(e) => setStart(e.target.value)} /></Field>
              <Field label="End"><input type="date" className={inputCls} value={end} max={today()} onChange={(e) => setEnd(e.target.value)} /></Field>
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
              <Field label="Risk-free rate (%)" hint="annual"><input className={inputCls} value={riskFree} onChange={(e) => setRiskFree(e.target.value)} /></Field>
              <Field label="Commission (%)" hint="per side"><input className={inputCls} value={commission} onChange={(e) => setCommission(e.target.value)} /></Field>
              <Field label="Slippage (%)" hint="per side"><input className={inputCls} value={slippage} onChange={(e) => setSlippage(e.target.value)} /></Field>
            </div>

            <button
              onClick={run}
              disabled={running || instrumentId === null}
              className="flex w-full items-center justify-center gap-2 rounded-full bg-ink px-5 py-3 text-sm font-semibold text-ink-foreground transition hover:opacity-90 disabled:opacity-50"
            >
              <Play className="size-4" />
              {running ? "Running variants…" : "Run experiment"}
            </button>
            {runError && <p className="rounded-2xl bg-negative/10 p-3 text-sm text-negative">{runError}</p>}
          </Card>

          <div className="space-y-6">
            <Card variant="white">
              <label className="block">
                <span className="mb-1 block text-xs font-medium text-muted">Saved experiments</span>
                <select
                  className="w-full rounded-xl border border-border bg-card-muted px-3 py-2.5 text-sm outline-none focus:border-accent"
                  value={selectedId ?? ""}
                  onChange={(e) => router.replace(e.target.value ? `${pathname}?id=${e.target.value}` : pathname, { scroll: false })}
                >
                  <option value="">{list.length === 0 ? "None yet" : "Select an experiment…"}</option>
                  {list.map((x) => (
                    <option key={x.id} value={x.id}>
                      #{x.id} · {x.name} · {x.instrument.symbol} · {x.variant_count} variants · {x.start_date} → {x.end_date}
                    </option>
                  ))}
                </select>
              </label>
            </Card>

            {running && <Card variant="white"><Loader label="Running variants" /></Card>}
            {!running && !exp && (
              <Card variant="white" className="p-10 text-center">
                <p className="font-medium">No experiment open</p>
                <p className="mt-1 text-sm text-muted">Run a new one on the left, or open a saved one above.</p>
              </Card>
            )}
            {!running && exp?.status === "loading" && <Card variant="white"><Loader label="Loading experiment" /></Card>}
            {!running && exp?.status === "error" && <Card variant="white" className="text-sm text-negative">Could not load: {exp.message}</Card>}

            {!running && data && (
              <>
                <Card variant="white">
                  <h2 className="text-lg font-semibold">{data.name}</h2>
                  <p className="num text-xs text-muted">
                    {data.instrument.symbol} · {data.start_date} → {data.end_date} · {data.interval} · {data.variants.length} variants · capital {money(data.settings.initial_capital)} · commission {pct(data.settings.commission_pct, 2)} · slippage {pct(data.settings.slippage_pct, 2)}
                  </p>
                  {isNum(bh) && beat !== null && (
                    <p className="mt-3 text-sm">
                      Buy and hold returned <span className="num font-semibold">{pct(bh)}</span>.{" "}
                      <span className="font-semibold">{beat}</span> of {ranked.length} variants beat it on total return.
                    </p>
                  )}
                  <p className="mt-3 rounded-xl bg-card-muted p-3 text-xs">
                    Picking the best of {data.variants.length} variants on the same data overstates how it will do next. Re-run the winner on a different period before trusting it.
                  </p>
                </Card>

                <Card variant="white">
                  <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
                    <h3 className="font-semibold">Ranking</h3>
                    <label className="flex items-center gap-2 text-xs text-muted">
                      Rank by
                      <select
                        className="rounded-xl border border-border bg-card-muted px-2 py-1.5 text-sm text-foreground outline-none focus:border-accent"
                        value={sortKey}
                        onChange={(e) => setSortKey(e.target.value)}
                      >
                        {SORTS.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}
                      </select>
                    </label>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="num w-full text-sm">
                      <thead className="text-left text-xs text-muted">
                        <tr>
                          <th className="py-2 pr-2 font-sans font-medium">#</th>
                          <th className="pr-3 font-sans font-medium">Variant</th>
                          <th className="pr-3 text-right font-medium">Return</th>
                          <th className="pr-3 text-right font-medium">CAGR</th>
                          <th className="pr-3 text-right font-medium">Sharpe</th>
                          <th className="pr-3 text-right font-medium">Sortino</th>
                          <th className="pr-3 text-right font-medium">Max DD</th>
                          <th className="pr-3 text-right font-medium">Vol</th>
                          <th className="pr-3 text-right font-medium">Trades</th>
                          <th className="pr-3 text-right font-medium">Win</th>
                          <th className="text-right font-sans font-medium">Risk</th>
                        </tr>
                      </thead>
                      <tbody>
                        {ranked.map((v, i) => {
                          const m = v.metrics ?? {};
                          return (
                            <tr key={`${v.label}-${i}`} className="border-t border-border">
                              <td className="py-2 pr-2 text-muted">{i + 1}</td>
                              <td className="pr-3 font-sans">
                                <span className="flex items-center gap-2">
                                  <span className="inline-block size-2.5 rounded-full" style={{ background: i < PALETTE.length ? PALETTE[i] : "transparent" }} />
                                  {v.label}
                                </span>
                              </td>
                              <td className={`pr-3 text-right ${isNum(m.total_return) && m.total_return < 0 ? "text-negative" : ""}`}>{pct(m.total_return)}</td>
                              <td className="pr-3 text-right">{pct(m.cagr)}</td>
                              <td className="pr-3 text-right">{ratio(m.sharpe_ratio)}</td>
                              <td className="pr-3 text-right">{ratio(m.sortino_ratio)}</td>
                              <td className="pr-3 text-right">{pct(m.max_drawdown)}</td>
                              <td className="pr-3 text-right">{pct(m.annualized_volatility)}</td>
                              <td className="pr-3 text-right">{isNum(m.total_trades) ? m.total_trades : "—"}</td>
                              <td className="pr-3 text-right">{pct(m.win_rate, 0)}</td>
                              <td className="text-right font-sans">
                                {v.backtest_id && <Link href={`/risk-analytics?id=${v.backtest_id}`} className="underline underline-offset-2">open</Link>}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                  {ranked.length >= 2 && ranked[0].backtest_id && ranked[1].backtest_id && (
                    <Link
                      href={`/compare?a=${ranked[0].backtest_id}&b=${ranked[1].backtest_id}`}
                      className="mt-4 inline-block rounded-full bg-ink px-4 py-2 text-xs font-semibold text-ink-foreground hover:opacity-90"
                    >
                      Compare top two
                    </Link>
                  )}
                </Card>

                <Card variant="white">
                  <h3 className="mb-1 font-semibold">Growth of 100</h3>
                  <p className="mb-3 text-xs text-muted">Top {Math.min(PALETTE.length, ranked.length)} by the chosen metric, plus buy and hold. Each curve starts at 100.</p>
                  <div className="mb-2 flex flex-wrap gap-4 text-xs">
                    {lines.map((l) => (
                      <span key={l.name} className="flex items-center gap-2">
                        <span className="size-2.5 rounded-full" style={{ background: l.color }} />
                        {l.name}
                      </span>
                    ))}
                  </div>
                  <MultiChart lines={lines} />
                </Card>

                {failed.length > 0 && (
                  <Card variant="white">
                    <h3 className="mb-2 font-semibold">Variants that did not run</h3>
                    <ul className="space-y-1 text-sm">
                      {failed.map((v, i) => (
                        <li key={`${v.label}-${i}`} className="rounded-xl bg-negative/10 p-3">
                          <span className="font-medium">{v.label}</span>
                          <span className="block text-xs text-negative">{v.error ?? "Unknown error"}</span>
                        </li>
                      ))}
                    </ul>
                  </Card>
                )}
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

export default function ExperimentsPage() {
  return (
    <Suspense fallback={<Card variant="white"><Loader label="Loading" /></Card>}>
      <ExperimentsContent />
    </Suspense>
  );
}
