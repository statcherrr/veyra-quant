
"use client"/*! tailwindcss 4.3.3 | MIT License | https://tailwindcss.com */
import { useState, useEffect, useRef } from "react";
import { fetchGet, fetchPaginated } from "@/lib/api";

export default function Experiments() {
  const [experiments, setExperiments] = useState<any[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    async function loadData() {
      try {
        const data = await fetchGet<any[]>("/experiments/");
        setExperiments(data || []);
        setIsLoading(false);
      } catch (err) {
        console.error("Experiments load error:", err);
        setError(err instanceof Error ? err.message : "Unknown error");
        setIsLoading(false);
      }
    }

    loadData();
  }, []);

  if (isLoading) {
    return (
      <main className="min-h-screen bg-background p-8">
        <div className="max-w-7xl mx-auto">
          <div className="flex items-center justify-center py-12">
            <div className="inline-block animate-spin rounded-full h-8 w-8 border-b-2 border-accent"></div>
            <p className="mt-4 text-sm text-muted">Loading experiments...</p>
          </div>
        </div>
      </main>
    );
  }

  if (error) {
    return (
      <main className="min-h-screen p-8">
        <div className="max-w-7xl mx-auto text-center">
          <p className="text-negative text-lg mb-4">Error loading experiments</p>
          <button 
            onClick={() => window.location.reload()}
            className="btn btn-primary mt-4"
          >
            Retry
          </button>
        </div>
      </main>
    );
  }

  return (
    <main className="bg-background p-8">
      <div className="max-w-7xl mx-auto">
        <header className="mb-8">
          <h1 className="text-3xl font-bold text-foreground">
            Experiments
          </h1>
          <p className="text-muted mt-1">
            Quantitative experiment management and comparison
          </p>
        </header>

        {/* Experiments List */}
        <section className="mb-8">
          <h2 className="text-xl font-semibold text-foreground mb-3">
            Experiment History
          </h2>

          {experiments.length === 0 && (
            <div className="card p-8 text-center">
              <h2 className="text-xl font-semibold text-muted mb-3">
                No Experiments
              </h2>
              <p className="text-muted mb-4">
                Create your first experiment to track strategy configurations and 
                backtest results.
              </p>
              <p className="text-sm text-muted">
                Experiments persist in the database and can be compared side-by-side.
              </p>
            </div>
          )}

          {experiments.length > 0 && (
            <div className="overflow-x-auto">
              <table className="w-full min-w-md">
                <thead>
                  <tr>
                    <th className="text-left text-xs font-medium text-muted uppercase tracking-wider">
                      Experiment Name
                    </th>
                    <th className="text-left text-xs font-medium text-muted uppercase tracking-wider">
                      Strategy
                    </th>
                    <th className="text-left text-xs font-medium text-muted uppercase tracking-wider">
                      Instrument
                    </th>
                    <th className="text-left text-xs font-medium text-muted uppercase tracking-wider">
                      Parameters
                    </th>
                    <th className="text-left text-xs font-medium text-muted uppercase tracking-wider">
                      Status
                    </th>
                    <th className="text-left text-xs font-medium text-muted uppercase tracking-wider">
                      Created
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {experiments.map((exp, idx) => (
                    <tr key={idx} className="border-b">
                      <td className="font-medium text-foreground">
                        {exp.name || `Experiment #${idx + 1}`}
                      </td>
                      <td>
                        {exp.strategy_type || "—"}
                      </td>
                      <td>
                        {exp.symbol || "—"}
                      </td>
                      <td>
                        <code className="text-xs text-muted/60">
                          {JSON.stringify(exp.parameters || {}).substring(0, 80)}...
                        </code>
                      </td>
                      <td>
                        <span 
                          className="inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium"
                          style={{ 
                            backgroundColor: exp.status === "completed" 
                              ? "hsl(var(--positive))" 
                              : exp.status === "running" 
                                ? "hsl(var(--accent))" 
                                : "hsl(var(--muted))",
                            color: exp.status === "completed" 
                              ? "hsl(var(--positive))" 
                              : exp.status === "running" 
                                ? "hsl(var(--foreground))" 
                                : "hsl(var(--foreground))"
                          }}
                        >
                          {exp.status || "—"}
                        </span>
                      </td>
                      <td>
                        {exp.created_at || "—"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {/* No experiments message with CTA */}
          {experiments.length === 0 && (
            <p className="mt-4 text-center text-sm text-muted">
              Create your first experiment by configuring a strategy in the 
              <a href="/strategy-builder" className="text-accent hover:underline">
                Strategy Builder
              </a>, then running a backtest.
            </p>
          )}
        </section>

        {/* Experiment Comparison Tool */}
        <section>
          <h2 className="text-xl font-semibold text-foreground mb-3">
            Experiment Comparison
          </h2>

          {experiments.length < 2 && (
            <div className="card p-6 text-center">
              <p className="text-muted mb-3">
                Select at least 2 experiments to compare results side-by-side.
              </p>
              <p className="text-sm text-muted">
                Compare performance, risk metrics, and parameters across experiments.
              </p>
            </div>
          )}

          {experiments.length >= 2 && (
            <div className="grid grid-cols-1 gap-4">
              {experiments.map((exp, idx) => (
                <div 
                  key={idx}
                  className="card p-4 border-t border-border"
                  style={{ borderColor: idx === 0 ? "hsl(var(--accent))" : "transparent" }}
                >
                  <h3 className="text-sm font-medium text-foreground mb-2">
                    {exp.name || `Experiment #${idx + 1}`}
                  </h3>
                  <p className="text-xs text-muted">
                    {exp.strategy_type || "—"} strategy on {exp.symbol || "—"}
                  </p>
                  <p className="text-xs font-medium text-foreground">
                    {exp.metrics?.total_return !== undefined 
                      ? `${(exp.metrics.total_return * 100).toFixed(2)}% return` 
                      : "No results yet"}
                  </p>
                  <p className="text-xs text-muted">
                    Sharpe: {exp.metrics?.sharpe_ratio !== undefined 
                      ? exp.metrics.sharpe_ratio.toFixed(2) 
                      : "—"}
                  </p>
                </div>
              ))}
            </div>
          )}

          {/* Create New Experiment */}
          <section className="mt-6">
            <h2 className="text-xl font-semibold text-foreground mb-3">
              Create New Experiment
            </h2>

            <p className="text-muted mb-4">
              Configure a new experiment to track strategy variations and parameter 
              combinations.
            </p>

            <form className="space-y-4">
              <div>
                <label className="block text-sm text-muted mb-1">
                  Experiment Name
                </label>
                <input
                  type="text"
                  placeholder="Enter experiment name"
                  className="input"
                />
              </div>

              <div>
                <label className="block text-sm text-muted mb-1">
                  Description (optional)
                </label>
                <textarea
                  rows={2}
                  placeholder="Describe the experiment configuration and hypothesis"
                  className="input"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-sm text-muted mb-1">
                    Associated Strategy
                  </label>
                  <select className="select">
                    <option value="">Select a strategy</option>
                    <option value="ma_crossover">Moving Average Crossover</option>
                    <option value="momentum">Momentum</option>
                    <option value="mean_reversion">Mean Reversion</option>
                    <option value="rsi">RSI Strategy</option>
                    <option value="bollinger">Bollinger Band</option>
                    <option value="breakout">Breakout</option>
                    <option value="buy_hold">Buy & Hold</option>
                  </select>
                </div>

                <div>
                  <label className="block text-sm text-muted mb-1">
                    Primary Instrument
                  </label>
                  <select className="select">
                    <option value="">Select instrument</option>
                    {/* Instruments will be populated from backend */}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-sm text-muted mb-1">
                  Parameter Set
                </label>
                <textarea
                  rows={3}
                  placeholder="Enter parameters as JSON"
                  className="input"
                />
              </div>

              <button
                type="submit"
                className="btn btn-primary w-full"
              >
                Create Experiment
              </button>
            </form>
          </section>
        </section>
      </div>
    </main>
  );
}