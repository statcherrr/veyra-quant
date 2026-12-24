"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { Card } from "@/components/ui/card";
import { completeOnboardingStep } from "@/lib/onboarding";
import { Loader } from "@/components/ui/loader";
import { strategyLabel } from "@/lib/format";

type StrategyInfo = {
  id: number;
  name: string;
  description: string | null;
  params: Record<string, number>;
};

const RULES: Record<string, string> = {
  ma_crossover: "Long while the short SMA is above the long SMA. Flat otherwise.",
  momentum: "Long while the return over lookback bars is above the threshold. Flat otherwise.",
  mean_reversion: "Buy when the z-score of close falls below -entry_z. Sell when it recovers to exit_z.",
  rsi: "Buy when RSI (Wilder) drops below oversold. Sell when it rises above overbought.",
  bollinger: "Buy when close drops below the lower band. Sell when close returns to the middle band.",
  breakout: "Buy when close beats the prior entry_window-bar high. Sell when close breaks the prior exit_window-bar low.",
  buy_hold: "Always long. Baseline to compare every other strategy against.",
};

export default function StrategyBuilderPage() {
  const [items, setItems] = useState<StrategyInfo[]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const [state, setState] = useState<"loading" | "ok" | "error">("loading");
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 20000);
    fetch("/v1/backtesting/strategy-params", { signal: controller.signal })
      .then(async (r) => {
        if (!r.ok) throw new Error(`Request failed (${r.status})`);
        return (await r.json()) as { items: StrategyInfo[] };
      })
      .then((data) => {
        if (cancelled) return;
        setItems(data.items);
        setSelected(data.items[0]?.name ?? null);
        setState("ok");
      })
      .catch((e: Error) => {
        if (cancelled) return;
        setError(controller.signal.aborted ? "The request timed out. Check the connection and retry." : e.message);
        setState("error");
      });
    return () => {
      cancelled = true;
      window.clearTimeout(timeout);
      controller.abort();
    };
  }, []);

  const current = items.find((s) => s.name === selected) ?? null;
  const paramEntries = current ? Object.entries(current.params) : [];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-4xl font-semibold tracking-tight">Strategy Builder</h1>
        <p className="mt-1 text-sm text-muted">
          Strategies the engine can run, with their exact rules and default parameters.
        </p>
      </div>

      {state === "loading" && (
        <Card variant="white"><Loader label="Loading strategies" /></Card>
      )}
      {state === "error" && (
        <Card variant="white" className="text-sm text-negative">
          Could not load strategies: {error}
        </Card>
      )}

      {state === "ok" && items.length === 0 && (
        <Card variant="white" className="space-y-2 p-6">
          <h2 className="font-semibold">No strategies are available yet</h2>
          <p className="text-sm text-muted">
            The strategy catalogue is empty. Refresh after the backend has initialized its built-in strategies.
            If this continues, check the strategy-params API response.
          </p>
        </Card>
      )}

      {state === "ok" && items.length > 0 && (
        <div className="grid gap-6 lg:grid-cols-[320px_1fr]">
          <Card variant="white" className="space-y-1 p-3">
            {items.map((s) => (
              <button
                key={s.id}
                onClick={() => { setSelected(s.name); completeOnboardingStep("3"); }}
                className={`w-full rounded-2xl px-4 py-3 text-left text-sm transition ${
                  s.name === selected ? "bg-ink text-ink-foreground" : "hover:bg-card-muted"
                }`}
              >
                <span className="font-semibold">{strategyLabel(s.name)}</span>
                <span className={`block text-xs ${s.name === selected ? "opacity-70" : "text-muted"}`}>
                  {s.description}
                </span>
              </button>
            ))}
          </Card>

          {current && (
            <Card variant="white" className="space-y-5">
              <div>
                <h2 className="text-2xl font-semibold">{strategyLabel(current.name)}</h2>
                <p className="mt-1 text-sm text-muted">{RULES[current.name] ?? current.description}</p>
              </div>

              <div>
                <h3 className="mb-2 text-sm font-semibold">Parameters</h3>
                {paramEntries.length === 0 ? (
                  <p className="text-sm text-muted">No parameters.</p>
                ) : (
                  <table className="num w-full max-w-md text-sm">
                    <thead className="text-left text-xs text-muted">
                      <tr>
                        <th className="py-1 font-medium">Name</th>
                        <th className="text-right font-medium">Default</th>
                      </tr>
                    </thead>
                    <tbody>
                      {paramEntries.map(([k, v]) => (
                        <tr key={k} className="border-t border-border">
                          <td className="py-2">{k}</td>
                          <td className="text-right">{v}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>

              <p className="rounded-2xl bg-card-muted p-3 text-xs text-muted">
                Long/flat only. A signal on bar t fills at the open of bar t+1. Costs apply on every entry and exit.
              </p>

              <Link
                href="/backtesting"
                className="inline-flex items-center gap-2 rounded-full bg-ink px-5 py-2.5 text-sm font-semibold text-ink-foreground hover:opacity-90"
              >
                Backtest it <ArrowRight className="size-4" />
              </Link>
            </Card>
          )}
        </div>
      )}
    </div>
  );
}
