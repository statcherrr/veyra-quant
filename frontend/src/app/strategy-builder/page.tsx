"use client"
/*! tailwindcss 4.3.3 | MIT License | https://tailwindcss.com */
import { useState, useEffect } from "react";
import { fetchPaginated } from "@/lib/api";

export interface Strategy {
  id: number;
  name: string;
  description: string;
  category?: string;
  parameters: any[];
}

export default function StrategyBuilder() {
  const [strategies, setStrategies] = useState<Strategy[]>([]);
  const [selectedStrategy, setSelectedStrategy] = useState<Strategy | null>(null);
  const [instruments, setInstruments] = useState<any[]>([]);
  const [selectedInstrument, setSelectedInstrument] = useState<any | null>(null);
  const [capital, setCapital] = useState(100000);
  const [frequency, setFrequency] = useState("daily");
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    async function loadData() {
      try {
        // Fetch strategies from API
        const stratData = await fetchPaginated<Strategy>("/strategies/");
        setStrategies(stratData.items);

        // Fetch instruments
        const marketsData = await fetchPaginated<any>("/markets/");
        setInstruments(marketsData.items);

        // Do NOT auto-select first strategy/instrument
        setIsLoading(false);
      } catch (err) {
        console.error("Strategy Builder load error:", err);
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
            <p className="mt-4 text-sm text-muted">Loading strategy builder...</p>
          </div>
        </div>
      </main>
    );
  }

  if (error) {
    return (
      <main className="min-h-screen p-8">
        <div className="max-w-7xl mx-auto text-center">
          <p className="text-negative text-lg mb-4">Error loading strategy builder</p>
          <button onClick={() => window.location.reload()} className="btn btn-primary mt-4">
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
            Strategy Builder
          </h1>
          <p className="text-muted mt-1">
            Develop and configure quantitative trading strategies
          </p>
        </header>

        {/* Strategy Selection */}
        <section className="card mb-6 p-4">
          <h2 className="text-sm font-medium text-muted mb-3">
            Select Strategy
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
            {strategies.map((strat: Strategy, idx: number) => (
              <button
                key={strat.id}
                onClick={() => setSelectedStrategy(strat)}
                className="flex items-center justify-between py-2 px-3 rounded-md border border-border bg-background text-sm hover:bg-accent/5 transition-colors"
                style={{
                  color:
                    selectedStrategy?.id === strat.id
                      ? "hsl(var(--foreground))"
                      : "hsl(var(--muted))",
                }}
              >
                <span>{strat.name}</span>
                {selectedStrategy?.id === strat.id && (
                  <svg
                    width="14"
                    height="14"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <path d="M5 12h14M12 5l7 7-7 7"></path>
                  </svg>
                )}
              </button>
            ))}
          </div>
          {strategies.length === 0 && (
            <p className="mt-2 text-xs text-muted">
              No strategies loaded from API
            </p>
          )}
        </section>

        {/* Strategy Configuration - shown when a strategy is selected */}
        {selectedStrategy && (
          <section className="card mb-6 p-6">
            <h2 className="text-xl font-semibold text-foreground mb-4">
              {selectedStrategy.name}
            </h2>
            {selectedStrategy.description && (
              <p className="text-muted mb-4">
                {selectedStrategy.description}
              </p>
            )}

            <form>
              <div className="mb-4">
                <label className="block text-sm text-muted mb-1">
                  Select Instrument
                </label>
                <select
                  onChange={(e) =>
                    setSelectedInstrument(
                      instruments.find((i: any) => i.symbol === e.target.value) || null
                    )
                  }
                  className="select"
                >
                  <option value="">All Instruments</option>
                  {instruments.map((inst: any) => (
                    <option key={inst.symbol} value={inst.symbol}>
                      {inst.symbol} {inst.name || ""}
                    </option>
                  ))}
                </select>
              </div>

              <div className="mb-4">
                <label className="block text-sm text-muted mb-1">
                  Initial Capital
                </label>
                <input
                  type="number"
                  value={capital}
                  onChange={(e) => setCapital(Number(e.target.value))}
                  min="100"
                  max="10000000"
                  step="100"
                  className="input"
                />
              </div>

              <div className="mb-4">
                <label className="block text-sm text-muted mb-1">
                  Frequency
                </label>
                <select
                  value={frequency}
                  onChange={(e) => setFrequency(e.target.value)}
                  className="select"
                >
                  <option value="daily">Daily</option>
                  <option value="hourly">Hourly</option>
                  <option value="minute">Minute</option>
                </select>
              </div>

              <div className="mb-4">
                <label className="block text-sm text-muted mb-2">
                  Parameters
                </label>
                {selectedStrategy.parameters?.map((param: any, idx: number) => (
                  <div key={idx} className="space-y-2">
                    <label className="block text-xs text-muted mb-1">
                      {param.label}
                    </label>
                    {param.type === "number" && (
                      <input
                        type="number"
                        value={
                          param.value !== undefined ? param.value : 0
                        }
                        min={
                          param.min !== undefined ? param.min : 0
                        }
                        max={
                          param.max !== undefined ? param.max : 1000
                        }
                        step={param.step !== undefined ? param.step : 1}
                        className="input"
                      />
                    )}
                    {param.type === "select" && (
                      <select className="select">
                        {param.options?.map((opt: any, i: number) => (
                          <option key={i} value={opt.value || opt}>
                            {opt.label || opt}
                          </option>
                        ))}
                      </select>
                    )}
                  </div>
                ))}

                {selectedStrategy.parameters?.length === 0 && (
                  <p className="text-xs text-muted mt-2">
                    No parameters configured for this strategy
                  </p>
                )}
              </div>
            </form>
          </section>
        )}

        {/* No strategy selected - shown when nothing is configured */}
        {!selectedStrategy && (
          <div className="card p-8 text-center">
            <h2 className="text-xl font-semibold text-muted mb-3">
              Select a Strategy
            </h2>
            <p className="text-muted mb-4">
              Choose a strategy from the list above to configure parameters
            </p>
            <p className="text-sm text-muted">
              Strategies available from the engine
            </p>
          </div>
        )}

        {/* Backtesting section - always visible when strategy is selected */}
        {selectedStrategy && (
          <section className="card p-4 border-t border-border">
            <h2 className="text-sm font-medium text-foreground mb-3">
              Ready for Backtesting
            </h2>
            <p className="text-muted mb-2">
              Configured strategy: {selectedStrategy.name}
            </p>
            <p className="text-sm text-foreground">
              Instrument: {selectedInstrument?.symbol || "None selected"}
            </p>
            <p className="text-sm text-muted">
              Capital: {capital > 0 ? `$${capital.toLocaleString()}` : "$0"}
            </p>
            <button
              onClick={() => {
                const params = new URLSearchParams({
                  strategy: selectedStrategy.id.toString(),
                  instrument: selectedInstrument?.symbol || "",
                  capital: capital.toString(),
                  frequency,
                });
                window.location.href = `/backtesting?${params.toString()}`;
              }}
              className="btn btn-primary w-full mt-2"
            >
              Send to Backtesting
            </button>
          </section>
        )}
      </div>
    </main>
  );
}