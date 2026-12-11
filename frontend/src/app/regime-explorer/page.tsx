"use client"
/*! tailwindcss 4.3.3 | MIT License | https://tailwindcss.com */
import { useState, useEffect } from "react";
import { fetchPaginated, fetchGet } from "@/lib/api";

export default function RegimeExplorer() {
  const [instruments, setInstruments] = useState<any[]>([]);
  const [selectedInstrument, setSelectedInstrument] = useState<any | null>(null);
  const [regimeLabels, setRegimeLabels] = useState<any[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    async function loadData() {
      try {
        // Fetch instruments
        const marketsData = await fetchPaginated<any>("/markets/");
        setInstruments(marketsData.items);

        // Fetch regime labels for first instrument
        if (marketsData.items.length > 0) {
          const firstInstrument = marketsData.items[0];
          const instrumentId = firstInstrument.id;
          const regimesResp = await fetchGet<any[]>(`/regimes/${instrumentId}`);
          setRegimeLabels(regimesResp || []);
        }

        // Select first instrument
        if (marketsData.items.length > 0 && !selectedInstrument) {
          setSelectedInstrument(marketsData.items[0]);
        }

        setIsLoading(false);
      } catch (err) {
        console.error("Regime Explorer load error:", err);
        setError(err instanceof Error ? err.message : "Unknown error");
        setIsLoading(false);
      }
    }

    loadData();
  }, [selectedInstrument]);

  if (isLoading) {
    return (
      <main className="min-h-screen bg-background p-8">
        <div className="max-w-7xl mx-auto">
          <div className="flex items-center justify-center py-12">
            <div className="inline-block animate-spin rounded-full h-8 w-8 border-b-2 border-accent"></div>
            <p className="mt-4 text-sm text-muted">Loading regime explorer...</p>
          </div>
        </div>
      </main>
    );
  }

  if (error) {
    return (
      <main className="min-h-screen p-8">
        <div className="max-w-7xl mx-auto text-center">
          <p className="text-negative text-lg mb-4">Error loading regime explorer</p>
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

  // If no instrument selected, show instrument selection
  if (!selectedInstrument) {
    return (
      <main className="bg-background p-8">
        <div className="max-w-7xl mx-auto">
          <header className="mb-8">
            <h1 className="text-3xl font-bold text-foreground">
              Regime Explorer
            </h1>
            <p className="text-muted mt-1">
              Market regime detection using ensemble approach
            </p>
          </header>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <div className="card p-6">
              <h2 className="text-xl font-semibold text-foreground mb-4">
                Select Instrument
              </h2>
              <div className="space-y-3">
                {instruments.map((inst: any, idx: number) => (
                  <button
                    key={idx}
                    onClick={() => setSelectedInstrument(inst)}
                    className="w-full flex items-center justify-between py-2 px-3 rounded-md border border-border bg-background text-sm hover:bg-accent/5 transition-colors"
                  >
                    <span>{inst.symbol} {inst.name || ""}</span>
                    <svg
                      width="16"
                      height="16"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    >
                      <path d="M5 12h14M12 5l7 7-7 7"></path>
                    </svg>
                  </button>
                ))}
              </div>
            </div>

            <div className="card p-6">
              <h2 className="text-xl font-semibold text-foreground mb-4">
                Regime Detection Methodology
              </h2>
              <p className="text-muted mb-3">
                Veyra Quant employs an ensemble approach to regime detection, combining
                multiple models for robust classification:
              </p>
              <ul className="list-disc list-inside space-y-1 text-sm text-muted">
                <li>
                  <span className="font-medium">Hidden Markov Models (HMM):</span>
                  Markov state transitions based on observed price features
                </li>
                <li>
                  <span className="font-medium">K-Means Clustering:</span>
                  Grouping similar market regimes based on volatility, momentum, and
                  correlation characteristics
                </li>
                <li>
                  <span className="font-medium">Volatility-Based Classification:</span>
                  Regime classification using rolling volatility percentiles and
                  regime threshold detection
                </li>
                <li>
                  <span className="font-medium">Trend/Momentum Characteristics:</span>
                  Additional features including trend strength, momentum ratios, and
                  regime transition probabilities
                </li>
              </ul>
              <p className="text-xs text-muted mt-3">
                The ensemble combines model predictions through weighted voting, where
                each model's confidence and historical accuracy inform its weight.
              </p>
            </div>
          </div>
        </div>
      </main>
    );
  }

  return (
    <main className="bg-background p-8">
      <div className="max-w-7xl mx-auto">
        <header className="mb-8">
          <h1 className="text-3xl font-bold text-foreground">
            Regime Explorer - {selectedInstrument?.symbol}
          </h1>
          <p className="text-muted mt-1">
            Regime analysis for {selectedInstrument?.name || ""}
          </p>
        </header>

        {/* Instrument Selector */}
        <section className="card mb-6 p-4">
          <h2 className="text-sm font-medium text-muted mb-3">
            Select Instrument
          </h2>
          <div className="grid grid-cols-2 gap-2">
            {instruments.map((inst: any, idx: number) => (
              <button
                key={idx}
                onClick={() => setSelectedInstrument(inst)}
                className="flex items-center justify-between py-1 px-3 rounded-md border border-border bg-background text-sm hover:bg-accent/5 transition-colors"
                style={{
                  color: selectedInstrument?.id === inst.id
                    ? "hsl(var(--foreground))"
                    : "hsl(var(--muted))",
                }}
              >
                <span>{inst.symbol} {inst.name || ""}</span>
                {selectedInstrument?.id === inst.id && (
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
        </section>

        {/* Regime History */}
        <section>
          <h2 className="text-xl font-semibold text-foreground mb-3">
            Regime History
          </h2>

          {regimeLabels.length === 0 && selectedInstrument && (
            <p className="text-muted text-sm">
              No regime data available for {selectedInstrument.symbol}. Regime
              detection requires sufficient historical data.
            </p>
          )}

          {regimeLabels.length > 0 && (
            <div className="overflow-x-auto">
              <table className="w-full min-w-md">
                <thead>
                  <tr>
                    <th className="text-left text-xs font-medium text-muted uppercase tracking-wider">
                      Date
                    </th>
                    <th className="text-left text-xs font-medium text-muted uppercase tracking-wider">
                      Regime
                    </th>
                    <th className="text-left text-xs font-medium text-muted uppercase tracking-wider">
                      Confidence
                    </th>
                    <th className="text-left text-xs font-medium text-muted uppercase tracking-wider">
                      Model
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {regimeLabels.map((label: any, idx: number) => (
                    <tr key={idx} className="border-b">
                      <td className="font-medium text-foreground">
                        {label.date || "—"}
                      </td>
                      <td>
                        <span
                          className="inline-flex items-center rounded px-2 py-0.5 text-xs font-medium"
                          style={{
                            backgroundColor: label.regime === "bull"
                              ? "hsl(var(--positive))"
                              : label.regime === "bear"
                                ? "hsl(var(--risk-negative))"
                                : label.regime === "sideways"
                                  ? "hsl(var(--muted))"
                                  : "hsl(var(--accent))",
                            color: label.regime === "bull"
                              ? "hsl(var(--positive))"
                              : label.regime === "bear"
                                ? "hsl(var(--risk-positive))"
                                : label.regime === "sideways"
                                  ? "hsl(var(--foreground))"
                                  : "hsl(var(--foreground))",
                          }}
                        >
                          {label.regime || "—"}
                        </span>
                      </td>
                      <td>
                        {label.confidence !== undefined
                          ? `${label.confidence.toFixed(2)}`
                          : "—"}
                      </td>
                      <td>
                        {label.model || "—"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {/* No data message */}
          {regimeLabels.length === 0 && !isLoading && (
            <p className="mt-4 text-center text-sm text-muted">
              No regime classifications available. Ensure sufficient historical data
              and try a different instrument.
            </p>
          )}
        </section>

        {/* Regime Timeline */}
        <section className="mt-6">
          <h2 className="text-xl font-semibold text-foreground mb-3">
            Regime Timeline
          </h2>

          {regimeLabels.length > 0 && regimeLabels.length < 30 && (
            <div className="chart-container h-48 rounded-lg mb-4">
              {/* Timeline chart placeholder */}
              <div
                className="relative h-full w-full bg-muted/30 rounded-lg flex items-center justify-center min-h-[200px]"
              >
                <p className="text-muted text-center py-6">
                  Regime timeline chart will render here
                </p>
              </div>
            </div>
          )}

          {regimeLabels.length >= 30 && (
            <p className="text-sm text-muted">
              {regimeLabels.length} regime labels available. Timeline visualization
              available for smaller datasets.
            </p>
          )}
        </section>

        {/* Transition Matrix */}
        <section className="mt-6">
          <h2 className="text-xl font-semibold text-foreground mb-3">
            Regime Transition Matrix
          </h2>

          <p className="text-muted mb-3">
            Transition probabilities between different market regimes, calculated from
            historical regime label sequences.
          </p>

          <div className="chart-container h-48 rounded-lg mb-4">
            {/* Transition matrix placeholder */}
            <div
              className="relative h-full w-full bg-muted/30 rounded-lg flex items-center justify-center min-h-[200px]"
            >
              <p className="text-muted text-center py-6">
                Transition matrix will render here
              </p>
            </div>
          </div>

          <p className="text-sm text-muted">
            Model disagreement and confidence metrics will appear once regime detection
            is complete for the selected instrument.
          </p>
        </section>
      </div>
    </main>
  );
}