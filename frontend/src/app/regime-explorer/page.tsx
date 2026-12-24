"use client";

import { useEffect, useMemo, useState } from "react";
import { Card } from "@/components/ui/card";
import { completeOnboardingStep } from "@/lib/onboarding";
import { Loader } from "@/components/ui/loader";
import { RegimeChart } from "@/components/chart/regime-chart";
import { REGIME_COLORS, regimeLabel } from "@/lib/regimes";

type Instrument = { symbol: string; name: string };
type Stat = {
  regime: string;
  bars: number;
  share: number;
  episodes: number;
  avg_duration: number | null;
  next_bar_mean_ann: number | null;
  next_bar_vol_ann: number | null;
  next_bar_obs: number;
  thin: boolean;
};
type Resp = {
  symbol: string;
  interval: string;
  bars: number;
  warmup_bars: number;
  labelled_bars: number;
  labelled_from: string;
  end: string;
  data_source: string;
  data_fetched_at: string | null;
  series: { t: string; close: number | null; regime: string | null; confidence: number | null }[];
  current: {
    regime: string;
    confidence: number | null;
    since: string;
    bars_in_regime: number;
    votes: { trend: string | null; kmeans: string | null; vol: string | null };
  };
  stats: Stat[];
  transitions: { regimes: string[]; probs: (number | null)[][]; row_counts: number[] };
  warnings: string[];
  assumptions: string[];
};
type Load<T> = { status: "loading" } | { status: "error"; message: string } | { status: "ok"; data: T };

async function getJson<T>(path: string): Promise<T> {
  const r = await fetch(path, { headers: { Accept: "application/json" } });
  const body: unknown = await r.json().catch(() => null);
  if (!r.ok) {
    const detail = (body as { detail?: unknown } | null)?.detail;
    throw new Error(typeof detail === "string" ? detail : `Request failed (${r.status})`);
  }
  return body as T;
}

const isNum = (n: unknown): n is number => typeof n === "number" && Number.isFinite(n);
const pct = (n: number | null | undefined, d = 1) => (isNum(n) ? `${(n * 100).toFixed(d)}%` : "—");
const voteLabel = (v: string | null) => (v === "calm" ? "Calm (no vote)" : regimeLabel(v));

function Pills<T extends string>({
  value, options, onChange,
}: {
  value: T;
  options: { value: T; label: string }[];
  onChange: (v: T) => void;
}) {
  return (
    <div className="inline-flex rounded-full bg-card-muted p-1">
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

function Dot({ regime }: { regime: string }) {
  return <span className="inline-block size-2.5 rounded-full" style={{ background: REGIME_COLORS[regime] ?? "#999" }} />;
}

export default function RegimeExplorerPage() {
  const [instruments, setInstruments] = useState<Load<Instrument[]>>({ status: "loading" });
  const [symbol, setSymbol] = useState("");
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
        setSymbol(items[0]?.symbol ?? "");
      })
      .catch((e: Error) => !cancelled && setInstruments({ status: "error", message: e.message }));
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!symbol) return;
    let cancelled = false;
    setResp({ status: "loading" });
    getJson<Resp>(`/v1/markets/${encodeURIComponent(symbol)}/regimes?interval=${interval}&range=${range}`)
      .then((d) => { if (!cancelled) { setResp({ status: "ok", data: d }); completeOnboardingStep("6"); } })
      .catch((e: Error) => !cancelled && setResp({ status: "error", message: e.message }));
    return () => {
      cancelled = true;
    };
  }, [symbol, interval, range]);

  const data = resp?.status === "ok" ? resp.data : null;
  const points = useMemo(
    () => (data ? data.series.flatMap((p) => (isNum(p.close) ? [{ time: p.t, value: p.close, regime: p.regime }] : [])) : []),
    [data],
  );

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-4xl font-semibold tracking-tight">Regime Explorer</h1>
        <p className="mt-1 text-sm text-muted">
          Trend, volatility and K-Means detectors vote on each bar. Every label uses only data available at that bar.
        </p>
      </div>

      <Card variant="white" className="flex flex-wrap items-end gap-4">
        {instruments.status === "loading" && <Loader label="Loading instruments" className="py-2" />}
        {instruments.status === "error" && <p className="text-sm text-negative">Could not load instruments: {instruments.message}</p>}
        {instruments.status === "ok" && (
          <>
            <label className="block">
              <span className="mb-1 block text-xs font-medium text-muted">Instrument</span>
              <select
                className="rounded-xl border border-border bg-card-muted px-3 py-2 text-sm outline-none focus:border-accent"
                value={symbol}
                onChange={(e) => setSymbol(e.target.value)}
              >
                {instruments.data.map((i) => (
                  <option key={i.symbol} value={i.symbol}>{i.symbol} — {i.name}</option>
                ))}
              </select>
            </label>
            <div>
              <span className="mb-1 block text-xs font-medium text-muted">Bars</span>
              <Pills value={interval} onChange={setIntervalV} options={[{ value: "1d", label: "Daily" }, { value: "1wk", label: "Weekly" }]} />
            </div>
            <div>
              <span className="mb-1 block text-xs font-medium text-muted">History</span>
              <Pills value={range} onChange={setRange} options={[{ value: "5y", label: "5 years" }, { value: "max", label: "Max" }]} />
            </div>
          </>
        )}
        {instruments.status === "ok" && instruments.data.length === 0 && (
          <p className="text-sm text-muted">No instruments loaded. Add one in Markets.</p>
        )}
      </Card>

      {resp?.status === "loading" && <Card variant="white"><Loader label="Detecting regimes" /></Card>}
      {resp?.status === "error" && (
        <Card variant="white" className="p-8 text-center">
          <p className="font-medium">No regimes computed</p>
          <p className="mx-auto mt-1 max-w-xl text-sm text-muted">{resp.message}</p>
        </Card>
      )}

      {data && (
        <>
          <Card variant="white">
            <div className="flex flex-wrap items-start justify-between gap-6">
              <div>
                <div className="text-xs text-muted">Current regime · {data.symbol}</div>
                <div className="mt-1 flex items-center gap-3 text-3xl font-semibold">
                  <Dot regime={data.current.regime} />
                  {regimeLabel(data.current.regime)}
                </div>
                <p className="num mt-2 text-xs text-muted">
                  since {data.current.since} · {data.current.bars_in_regime} bars · confidence {pct(data.current.confidence, 0)}
                </p>
              </div>
              <div className="grid gap-2 text-sm">
                {(
                  [["Trend / momentum", data.current.votes.trend], ["K-Means", data.current.votes.kmeans], ["Volatility", data.current.votes.vol]] as const
                ).map(([name, vote]) => (
                  <div key={name} className="flex items-center justify-between gap-6 rounded-xl bg-card-muted px-3 py-2">
                    <span className="text-muted">{name}</span>
                    <span className="font-medium">{voteLabel(vote)}</span>
                  </div>
                ))}
              </div>
            </div>
            {data.warnings.map((w) => (
              <p key={w} className="mt-3 rounded-xl bg-card-muted p-3 text-xs">{w}</p>
            ))}
          </Card>

          <Card variant="white">
            <h3 className="mb-1 font-semibold">Price coloured by regime</h3>
            <p className="num mb-3 text-xs text-muted">
              Labels from {data.labelled_from} ({data.warmup_bars}-bar warm-up shown in grey) · {data.labelled_bars} labelled of {data.bars} bars · data: {data.data_source}
            </p>
            <div className="mb-3 flex flex-wrap gap-4 text-xs">
              {["bull", "bear", "sideways", "volatile", "mixed"].map((r) => (
                <span key={r} className="flex items-center gap-2"><Dot regime={r} />{regimeLabel(r)}</span>
              ))}
            </div>
            <RegimeChart points={points} />
          </Card>

          <Card variant="white">
            <h3 className="mb-3 font-semibold">Regime statistics</h3>
            <div className="overflow-x-auto">
              <table className="num w-full text-sm">
                <thead className="text-left text-xs text-muted">
                  <tr>
                    <th className="py-2 font-sans font-medium">Regime</th>
                    <th className="text-right font-medium">Share</th>
                    <th className="text-right font-medium">Bars</th>
                    <th className="text-right font-medium">Episodes</th>
                    <th className="text-right font-medium">Avg length</th>
                    <th className="text-right font-medium">Next-bar return (ann.)</th>
                    <th className="text-right font-medium">Next-bar vol (ann.)</th>
                  </tr>
                </thead>
                <tbody>
                  {data.stats.map((s) => (
                    <tr key={s.regime} className="border-t border-border">
                      <td className="py-2 font-sans"><span className="flex items-center gap-2"><Dot regime={s.regime} />{regimeLabel(s.regime)}</span></td>
                      <td className="text-right">{pct(s.share)}</td>
                      <td className="text-right">{s.bars}</td>
                      <td className="text-right">{s.episodes}</td>
                      <td className="text-right">{isNum(s.avg_duration) ? s.avg_duration.toFixed(1) : "—"}</td>
                      <td className={`text-right ${isNum(s.next_bar_mean_ann) && s.next_bar_mean_ann < 0 ? "text-negative" : ""}`}>{pct(s.next_bar_mean_ann)}</td>
                      <td className="text-right">{pct(s.next_bar_vol_ann)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="mt-3 text-xs text-muted">
              Return and volatility are measured on the bar after each label, so they describe what followed, not what produced the label. Blank means fewer than 20 observations.
            </p>
          </Card>

          <Card variant="white">
            <h3 className="mb-1 font-semibold">Transitions</h3>
            <p className="mb-3 text-xs text-muted">Chance that the next bar is the column regime, given today is the row regime. The diagonal is persistence.</p>
            <div className="overflow-x-auto">
              <table className="num text-sm">
                <thead className="text-xs text-muted">
                  <tr>
                    <th className="py-2 pr-3 text-left font-sans font-medium">From → To</th>
                    {data.transitions.regimes.map((r) => (
                      <th key={r} className="px-3 text-right font-sans font-medium">{regimeLabel(r)}</th>
                    ))}
                    <th className="px-3 text-right font-sans font-medium">Bars</th>
                  </tr>
                </thead>
                <tbody>
                  {data.transitions.regimes.map((from, a) => (
                    <tr key={from} className="border-t border-border">
                      <td className="py-2 pr-3 font-sans"><span className="flex items-center gap-2"><Dot regime={from} />{regimeLabel(from)}</span></td>
                      {data.transitions.probs[a].map((p, b) => (
                        <td
                          key={b}
                          className="px-3 py-2 text-right"
                          style={isNum(p) ? { backgroundColor: `color-mix(in srgb, var(--accent) ${Math.round(p * 60)}%, transparent)` } : undefined}
                        >
                          {pct(p, 0)}
                        </td>
                      ))}
                      <td className="px-3 text-right text-muted">{data.transitions.row_counts[a]}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>

          <Card variant="white">
            <h3 className="mb-2 font-semibold">How regimes are decided</h3>
            <ul className="list-disc space-y-1 pl-5 text-sm text-muted">
              {data.assumptions.map((a) => <li key={a}>{a}</li>)}
            </ul>
          </Card>
        </>
      )}
    </div>
  );
}
