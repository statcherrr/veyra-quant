"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight, RefreshCw } from "lucide-react";
import { Card } from "@/components/ui/card";

type Row = Record<string, unknown>;
type Source<T> = { status: "loading" | "ok" | "error"; data: T; error?: string };

async function load(path: string): Promise<Row[]> {
  const resp = await fetch(path, { headers: { Accept: "application/json" } });
  if (!resp.ok) throw new Error(`${path} returned ${resp.status}`);
  const json = await resp.json();
  if (Array.isArray(json)) return json as Row[];
  if (json && Array.isArray(json.items)) return json.items as Row[];
  return [];
}

function useSource(path: string) {
  const [state, setState] = useState<Source<Row[]>>({ status: "loading", data: [] });
  const run = useCallback(async () => {
    setState({ status: "loading", data: [] });
    try {
      setState({ status: "ok", data: await load(path) });
    } catch (e) {
      setState({ status: "error", data: [], error: (e as Error).message });
    }
  }, [path]);
  useEffect(() => {
    run();
  }, [run]);
  return { ...state, reload: run };
}

const str = (v: unknown) => (v === null || v === undefined ? "—" : String(v));

function Kpi({
  label, source, variant, href,
}: {
  label: string;
  source: Source<Row[]>;
  variant: "dark" | "white" | "muted";
  href: string;
}) {
  const dark = variant === "dark";
  return (
    <Card variant={variant} className="flex min-h-[180px] flex-col justify-between">
      <p className={`text-sm font-medium ${dark ? "text-ink-foreground/70" : "text-muted"}`}>
        {label}
      </p>
      <p className="num text-5xl font-semibold tracking-tight">
        {source.status === "loading" ? "…" : source.status === "error" ? "n/a" : source.data.length}
      </p>
      <Link
        href={href}
        className={`inline-flex w-fit items-center gap-1 border-t border-dashed pt-3 text-sm underline-offset-4 hover:underline ${
          dark ? "border-white/20" : "border-black/15"
        }`}
      >
        Open <ArrowRight className="size-3.5" />
      </Link>
    </Card>
  );
}

function PanelState({
  source, empty, emptyHint,
}: {
  source: Source<Row[]>;
  empty: string;
  emptyHint: string;
}) {
  if (source.status === "loading")
    return <div className="h-24 animate-pulse rounded-2xl bg-card-muted" />;
  if (source.status === "error")
    return (
      <p className="rounded-2xl bg-negative/10 p-4 text-sm text-negative">
        Could not load: {source.error}
      </p>
    );
  if (source.data.length === 0)
    return (
      <div className="rounded-2xl border border-dashed border-border p-6 text-center">
        <p className="font-medium">{empty}</p>
        <p className="mt-1 text-sm text-muted">{emptyHint}</p>
      </div>
    );
  return null;
}

export default function OverviewPage() {
  const markets = useSource("/v1/markets/");
  const strategies = useSource("/v1/strategies/");
  const backtests = useSource("/v1/backtesting/");
  const experiments = useSource("/v1/backtesting/experiments");

  const reloadAll = () => {
    markets.reload();
    strategies.reload();
    backtests.reload();
    experiments.reload();
  };

  const steps = [
    { label: "Instruments loaded", done: markets.data.length > 0, href: "/markets" },
    { label: "Strategy configured", done: strategies.data.length > 0, href: "/strategy-builder" },
    { label: "Backtest completed", done: backtests.data.length > 0, href: "/backtesting" },
    { label: "Experiment saved", done: experiments.data.length > 0, href: "/experiments" },
  ];

  return (
    <div className="space-y-6">
      <div className="flex items-end justify-between gap-4">
        <div>
          <h1 className="text-4xl font-semibold tracking-tight">Overview</h1>
          <p className="mt-1 text-sm text-muted">Research environment status</p>
        </div>
        <button
          onClick={reloadAll}
          className="flex items-center gap-2 rounded-full border border-border bg-card px-4 py-2 text-sm font-medium shadow-soft hover:bg-card-muted"
        >
          <RefreshCw className="size-4" /> Refresh
        </button>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Kpi label="Instruments" source={markets} variant="dark" href="/markets" />
        <Kpi label="Strategies" source={strategies} variant="white" href="/strategy-builder" />
        <Kpi label="Backtests" source={backtests} variant="muted" href="/backtesting" />
        <Kpi label="Experiments" source={experiments} variant="muted" href="/experiments" />
      </div>

      <Card variant="dark" className="grid gap-6 md:grid-cols-[1fr_1.2fr]">
        <div>
          <h2 className="text-xl font-semibold">Research pipeline</h2>
          <p className="mt-2 text-sm text-ink-foreground/70">
            Markets → Strategy → Backtest → Risk → Experiments. Each step turns on when real
            data exists for it.
          </p>
        </div>
        <ul className="grid gap-2 sm:grid-cols-2">
          {steps.map((s) => (
            <li key={s.label}>
              <Link
                href={s.href}
                className="flex items-center justify-between rounded-2xl bg-white/10 px-4 py-3 text-sm hover:bg-white/15"
              >
                <span>{s.label}</span>
                <span
                  className={`size-2.5 rounded-full ${s.done ? "bg-positive" : "bg-white/30"}`}
                />
              </Link>
            </li>
          ))}
        </ul>
      </Card>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card variant="white">
          <h2 className="mb-4 text-lg font-semibold">Instrument watchlist</h2>
          <PanelState
            source={markets}
            empty="No instruments loaded"
            emptyHint="Open Markets to load instruments."
          />
          {markets.status === "ok" && markets.data.length > 0 && (
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-muted">
                  <th className="pb-2 font-medium">Symbol</th>
                  <th className="pb-2 font-medium">Name</th>
                  <th className="pb-2 font-medium">Class</th>
                </tr>
              </thead>
              <tbody>
                {markets.data.slice(0, 8).map((m, i) => (
                  <tr key={i} className="border-t border-border">
                    <td className="num py-2 font-medium">{str(m.symbol)}</td>
                    <td className="py-2">{str(m.name)}</td>
                    <td className="py-2 text-muted">{str(m.asset_class)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Card>

        <Card variant="white">
          <h2 className="mb-4 text-lg font-semibold">Recent backtests</h2>
          <PanelState
            source={backtests}
            empty="No backtests yet"
            emptyHint="Run one in Backtesting to see results here."
          />
          {backtests.status === "ok" && backtests.data.length > 0 && (
            <ul className="space-y-2 text-sm">
              {backtests.data.slice(0, 6).map((b, i) => (
                <li
                  key={i}
                  className="flex items-center justify-between rounded-2xl bg-card-muted px-4 py-3"
                >
                  <span className="font-medium">{str(b.name ?? b.id)}</span>
                  <span className="text-muted">{str(b.status)}</span>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </div>
  );
}
