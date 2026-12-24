"use client";

import { useEffect, useMemo, useState } from "react";
import { Card } from "@/components/ui/card";
import { completeOnboardingStep } from "@/lib/onboarding";
import { Loader } from "@/components/ui/loader";
import { MultiChart, type Line } from "@/components/chart/multi-chart";
import { SeriesChart } from "@/components/chart/series-chart";

type Instrument = { id: number; symbol: string; name: string };
type Stat = { symbol: string; name: string } & Record<string, number | string | null>;
type Resp = {
  symbols: string[];
  interval: string;
  start: string;
  end: string;
  bars: number;
  returns: number;
  years: number | null;
  data_source: string;
  stats: Stat[];
  growth: { symbol: string; points: { t: string; v: number }[] }[];
  correlation: { symbols: string[]; matrix: (number | null)[][] };
  rolling: { pair: [string, string]; window: number; points: { t: string; v: number | null }[] };
  warnings: string[];
  assumptions: string[];
};
type Load<T> = { status: "loading" } | { status: "error"; message: string } | { status: "ok"; data: T };

const PALETTE = ["#1f7a6d", "#c98a1b", "#7c5cd6", "#b8372f", "#2f7d4f", "#3b82c4"];
const MAX_PICK = 6;

const isNum = (n: unknown): n is number => typeof n === "number" && Number.isFinite(n);
const pct = (n: unknown, d = 1) => (isNum(n) ? `${(n * 100).toFixed(d)}%` : "—");
const pct2 = (n: unknown) => pct(n, 2);
const pct0 = (n: unknown) => pct(n, 0);
const ratio = (n: unknown) => (isNum(n) ? n.toFixed(2) : "—");
const ratio3 = (n: unknown) => (isNum(n) ? n.toFixed(3) : "—");

const ROWS: [string, string, (n: unknown) => string][] = [
  ["total_return", "Total return", pct],
  ["cagr", "CAGR", pct],
  ["volatility", "Volatility (ann.)", pct],
  ["sharpe", "Sharpe (rf 0)", ratio],
  ["max_drawdown", "Max drawdown", pct],
  ["current_drawdown", "Current drawdown", pct],
  ["var_95", "VaR 95% (1 bar)", pct2],
  ["worst_bar", "Worst bar", pct2],
  ["best_bar", "Best bar", pct2],
  ["pct_up", "Up bars", pct0],
  ["skew", "Skew", ratio],
  ["excess_kurtosis", "Excess kurtosis", ratio],
  ["autocorr_1", "Lag-1 autocorrelation", ratio3],
];

async function getJson<T>(path: string): Promise<T> {
  const r = await fetch(path, { headers: { Accept: "application/json" } });
  const body: unknown = await r.json().catch(() => null);
  if (!r.ok) {
    const detail = (body as { detail?: unknown } | null)?.detail;
    throw new Error(typeof detail === "string" ? detail : `Request failed (${r.status})`);
  }
  return body as T;
}

function Pills<T extends string>({
  value, options, onChange,
}: {
  value: T;
  options: { value: T; label: string }[];
  onChange: (v: T) => void;
}) {
  return (
    <div className="inline-flex rounded-full bg-card-muted/70 p-1">
      {options.map((o) => (
        <button
          key={o.value}
          onClick={() => onChange(o.value)}
          className={`rounded-full px-3 py-1 text-xs font-medium transition ${
            value === o.value ? "bg-ink text-ink-foreground" : "text-foreground/70 hover:text-foreground"
          }`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

const cellStyle = (v: number | null) =>
  isNum(v)
    ? {
        backgroundColor: `color-mix(in srgb, var(${v >= 0 ? "--accent" : "--negative"}) ${Math.round(Math.min(1, Math.abs(v)) * 65)}%, transparent)`,
      }
    : undefined;

export default function ResearchLabPage() {
  const [instruments, setInstruments] = useState<Load<Instrument[]>>({ status: "loading" });
  const [selected, setSelected] = useState<string[]>([]);
  const [interval, setIntervalV] = useState("1d");
  const [range, setRange] = useState("5y");
  const [resp, setResp] = useState<Load<Resp> | null>(null);

  useEffect(() => {
    let cancelled = false;
    getJson<{ items?: Instrument[] } | Instrument[]>("/v1/markets/")
      .then((j) => {
        if (cancelled) return;
        const items = Array.isArray(j) ? j : (j.items ?? []);
        setInstruments({ status: "ok", data: items });
        setSelected(items.slice(0, 3).map((i) => i.symbol));
      })
      .catch((e: Error) => !cancelled && setInstruments({ status: "error", message: e.message }));
    return () => {
      cancelled = true;
    };
  }, []);

  const key = selected.join(",");
  useEffect(() => {
    if (key.split(",").filter(Boolean).length < 2) {
      setResp(null);
      return;
    }
    let cancelled = false;
    setResp({ status: "loading" });
    getJson<Resp>(`/v1/markets/research?symbols=${encodeURIComponent(key)}&interval=${interval}&range=${range}`)
      .then((d) => { if (!cancelled) { setResp({ status: "ok", data: d }); if (d.symbols.length >= 2) completeOnboardingStep("2"); } })
      .catch((e: Error) => !cancelled && setResp({ status: "error", message: e.message }));
    return () => {
      cancelled = true;
    };
  }, [key, interval, range]);

  const toggle = (sym: string) =>
    setSelected((cur) =>
      cur.includes(sym) ? cur.filter((s) => s !== sym) : cur.length >= MAX_PICK ? cur : [...cur, sym],
    );

  const data = resp?.status === "ok" ? resp.data : null;
  const colorOf = (sym: string) => PALETTE[Math.max(0, data?.symbols.indexOf(sym) ?? 0) % PALETTE.length];

  const lines: Line[] = useMemo(
    () =>
      data
        ? data.growth.map((g, i) => ({
            name: g.symbol,
            color: PALETTE[i % PALETTE.length],
            data: g.points.map((p) => ({ time: p.t, value: p.v })),
          }))
        : [],
    [data],
  );

  const rolling = useMemo(
    () => (data ? data.rolling.points.flatMap((p) => (isNum(p.v) ? [{ time: p.t, value: p.v }] : [])) : []),
    [data],
  );

  const extremes = useMemo(() => {
    if (!data) return null;
    const syms = data.correlation.symbols;
    let hi: [string, string, number] | null = null;
    let lo: [string, string, number] | null = null;
    for (let a = 0; a < syms.length; a++) {
      for (let b = a + 1; b < syms.length; b++) {
        const v = data.correlation.matrix[a][b];
        if (!isNum(v)) continue;
        if (hi === null || v > hi[2]) hi = [syms[a], syms[b], v];
        if (lo === null || v < lo[2]) lo = [syms[a], syms[b], v];
      }
    }
    return { hi, lo };
  }, [data]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-4xl font-semibold tracking-tight">Research Lab</h1>
        <p className="mt-1 text-sm text-muted">
          Compare 2 to 6 instruments over exactly the same dates: performance, risk statistics and how they move together.
        </p>
      </div>

      <Card variant="white" className="space-y-4">
        {instruments.status === "loading" && <Loader label="Loading instruments" className="py-4" />}
        {instruments.status === "error" && <p className="text-sm text-negative">Could not load instruments: {instruments.message}</p>}
        {instruments.status === "ok" && instruments.data.length < 2 && (
          <p className="text-sm text-muted">Add at least two instruments in Markets first.</p>
        )}
        {instruments.status === "ok" && instruments.data.length >= 2 && (
          <>
            <div>
              <span className="mb-2 block text-xs font-medium text-muted">
                Instruments ({selected.length} of {MAX_PICK} max)
              </span>
              <div className="flex flex-wrap gap-1.5">
                {instruments.data.map((i) => {
                  const on = selected.includes(i.symbol);
                  const full = !on && selected.length >= MAX_PICK;
                  return (
                    <button
                      key={i.symbol}
                      onClick={() => toggle(i.symbol)}
                      disabled={full}
                      title={i.name}
                      className={`num rounded-full border px-3 py-1 text-xs font-medium transition disabled:opacity-40 ${
                        on ? "border-transparent bg-ink text-ink-foreground" : "border-border hover:bg-foreground/10"
                      }`}
                    >
                      {i.symbol}
                    </button>
                  );
                })}
              </div>
            </div>
            <div className="flex flex-wrap gap-6">
              <div>
                <span className="mb-1 block text-xs font-medium text-muted">Bars</span>
                <Pills value={interval} onChange={setIntervalV} options={[{ value: "1d", label: "Daily" }, { value: "1wk", label: "Weekly" }]} />
              </div>
              <div>
                <span className="mb-1 block text-xs font-medium text-muted">History</span>
                <Pills
                  value={range}
                  onChange={setRange}
                  options={[
                    { value: "6mo", label: "6M" },
                    { value: "1y", label: "1Y" },
                    { value: "5y", label: "5Y" },
                    { value: "max", label: "Max" },
                  ]}
                />
              </div>
            </div>
          </>
        )}
      </Card>

      {selected.length < 2 && instruments.status === "ok" && instruments.data.length >= 2 && (
        <Card variant="white" className="p-10 text-center">
          <p className="font-medium">Pick at least two instruments</p>
        </Card>
      )}
      {resp?.status === "loading" && <Card variant="white"><Loader label="Aligning dates and computing" /></Card>}
      {resp?.status === "error" && (
        <Card variant="white" className="p-8 text-center">
          <p className="font-medium">Could not run the comparison</p>
          <p className="mx-auto mt-1 max-w-xl text-sm text-muted">{resp.message}</p>
        </Card>
      )}

      {data && (
        <>
          <Card variant="white">
            <h3 className="font-semibold">Growth of 100</h3>
            <p className="num mb-3 text-xs text-muted">
              {data.start} → {data.end} · {data.bars} shared bars · {data.interval} · data: {data.data_source}
            </p>
            {data.warnings.map((w) => (
              <p key={w} className="mb-2 rounded-xl bg-card-muted/70 p-3 text-xs">{w}</p>
            ))}
            <div className="mb-2 flex flex-wrap gap-4 text-xs">
              {lines.map((l) => (
                <span key={l.name} className="flex items-center gap-2">
                  <span className="size-2.5 rounded-full" style={{ background: l.color }} />
                  <span className="num">{l.name}</span>
                </span>
              ))}
            </div>
            <MultiChart lines={lines} />
          </Card>

          <Card variant="white">
            <h3 className="mb-3 font-semibold">Statistics</h3>
            <div className="overflow-x-auto">
              <table className="num w-full text-sm">
                <thead className="text-left text-xs text-muted">
                  <tr>
                    <th className="py-2 pr-3 font-sans font-medium">Metric</th>
                    {data.stats.map((s) => (
                      <th key={s.symbol} className="px-2 text-right font-medium">
                        <span className="inline-flex items-center gap-2">
                          <span className="size-2.5 rounded-full" style={{ background: colorOf(String(s.symbol)) }} />
                          {s.symbol}
                        </span>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {ROWS.map(([k, label, fmt]) => (
                    <tr key={k} className="border-t border-border">
                      <td className="py-2 pr-3 font-sans text-muted">{label}</td>
                      {data.stats.map((s) => {
                        const v = s[k];
                        return (
                          <td key={s.symbol} className={`px-2 text-right ${isNum(v) && v < 0 && k.includes("return") ? "text-negative" : ""}`}>
                            {fmt(v)}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>

          <div className="grid gap-6 xl:grid-cols-2">
            <Card variant="white">
              <h3 className="mb-1 font-semibold">Correlation of bar returns</h3>
              {extremes?.hi && extremes.lo && (
                <p className="mb-3 text-xs text-muted">
                  Most alike: <span className="num font-medium text-foreground">{extremes.hi[0]}–{extremes.hi[1]} ({extremes.hi[2].toFixed(2)})</span>. Least alike:{" "}
                  <span className="num font-medium text-foreground">{extremes.lo[0]}–{extremes.lo[1]} ({extremes.lo[2].toFixed(2)})</span>.
                </p>
              )}
              <div className="overflow-x-auto">
                <table className="num text-sm">
                  <thead className="text-xs text-muted">
                    <tr>
                      <th className="py-2 pr-2" />
                      {data.correlation.symbols.map((s) => (
                        <th key={s} className="px-2 text-right font-medium">{s}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {data.correlation.symbols.map((a, i) => (
                      <tr key={a} className="border-t border-border">
                        <td className="py-2 pr-3 text-xs font-medium text-muted">{a}</td>
                        {data.correlation.matrix[i].map((v, j) => (
                          <td key={j} className="px-3 py-2 text-right" style={cellStyle(v)}>
                            {isNum(v) ? v.toFixed(2) : "—"}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>

            <Card variant="white">
              <h3 className="mb-1 font-semibold">
                Rolling correlation: {data.rolling.pair[0]} vs {data.rolling.pair[1]}
              </h3>
              <p className="mb-3 text-xs text-muted">{data.rolling.window}-bar window. Pairs rarely stay this stable.</p>
              <SeriesChart variant="line" precision={2} data={rolling} height={240} />
            </Card>
          </div>

          <Card variant="white">
            <h3 className="mb-2 font-semibold">How these numbers are calculated</h3>
            <ul className="list-disc space-y-1 pl-5 text-sm text-muted">
              {data.assumptions.map((a) => <li key={a}>{a}</li>)}
            </ul>
          </Card>
        </>
      )}
    </div>
  );
}
