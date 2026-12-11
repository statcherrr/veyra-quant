"use client"
/*! tailwindcss 4.3.3 | MIT License | https://tailwindcss.com */
import { useState, useEffect } from "react";

export default function ResearchLab() {
  const [instruments, setInstruments] = useState<any[]>([]);
  const [selectedInstrument, setSelectedInstrument] = useState<any | null>(null);
  const [dateRange, setDateRange] = useState<{ start: string; end: string }>(
    {
      start: "2026-01-01",
      end: "2026-12-31",
    },
  );
  const [frequency, setFrequency] = useState("daily");
  const [indicators, setIndicators] = useState<{
    sma: boolean;
    rsi: boolean;
    macd: boolean;
    bb: boolean;
  }>({ sma: true, rsi: true, macd: false, bb: false });
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    async function loadData() {
      try {
        const marketsResp = await fetch(`${process.env.NEXT_PUBLIC_BACKEND_URL}/v1/markets/`);
        if (!marketsResp.ok) throw new Error("Failed to fetch markets");
        const marketsData = await marketsResp.json();
        setInstruments(marketsData || []);

        if (!selectedInstrument && marketsData && marketsData.length > 0) {
          setSelectedInstrument(marketsData[0]);
        }

        setIsLoading(false);
      } catch (err) {
        console.error("Research Lab load error:", err);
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
            <p className="mt-4 text-sm text-muted">Loading research lab...</p>
          </div>
        </div>
      </main>
    );
  }

  if (error) {
    return (
      <main className="min-h-screen p-8">
        <div className="max-w-7xl mx-auto text-center">
          <p className="text-negative text-lg mb-4">Error loading research lab</p>
          <button onClick={() => window.location.reload()} className="btn btn-primary mt-4">
            Retry
          </button>
        </div>
      </main>
    );
  }

  if (!selectedInstrument) {
    return (
      <main className="bg-background p-8">
        <div className="max-w-7xl mx-auto">
          <header className="mb-8">
            <h1 className="text-3xl font-bold text-foreground">
              Research Lab
            </h1>
            <p className="text-muted mt-1">
              Configure research inputs and receive calculated outputs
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
                Research Configuration
              </h2>
              <form className="space-y-4">
                <div>
                  <label className="block text-sm text-muted mb-1">Date Range</label>
                  <div className="grid grid-cols-2 gap-3">
                    <input
                      type="date"
                      value={dateRange.start}
                      onChange={(e) =>
                        setDateRange({ start: e.target.value, end: dateRange.end })
                      }
                      className="input"
                    />
                    <input
                      type="date"
                      value={dateRange.end}
                      onChange={(e) =>
                        setDateRange({ start: dateRange.start, end: e.target.value })
                      }
                      className="input"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-sm text-muted mb-1">Frequency</label>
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

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-sm text-muted mb-1">Indicators</label>
                    <div className="space-y-2">
                      <label className="flex items-center gap-2 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={indicators.sma}
                          onChange={(e) =>
                            setIndicators((prev) => ({ ...prev, sma: e.target.checked }))
                          }
                          className="checkbox"
                        />
                        <span>SMA</span>
                      </label>
                      <label className="flex items-center gap-2 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={indicators.rsi}
                          onChange={(e) =>
                            setIndicators((prev) => ({ ...prev, rsi: e.target.checked }))
                          }
                          className="checkbox"
                        />
                        <span>RSI</span>
                      </label>
                      <label className="flex items-center gap-2 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={indicators.macd}
                          onChange={(e) =>
                            setIndicators((prev) => ({ ...prev, macd: e.target.checked }))
                          }
                          className="checkbox"
                        />
                        <span>MACD</span>
                      </label>
                      <label className="flex items-center gap-2 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={indicators.bb}
                          onChange={(e) =>
                            setIndicators((prev) => ({ ...prev, bb: e.target.checked }))
                          }
                          className="checkbox"
                        />
                        <span>Bollinger Bands</span>
                      </label>
                    </div>
                  </div>

                  <div>
                    <label className="block text-sm text-muted mb-1">Analysis Type</label>
                    <select className="select">
                      <option value="returns">Historical Returns</option>
                      <option value="volatility">Volatility Analysis</option>
                      <option value="correlation">Correlation Matrix</option>
                      <option value="technical">Technical Indicators</option>
                    </select>
                  </div>
                </div>

                <button type="submit" className="btn btn-primary w-full">
                  Run Analysis
                </button>
              </form>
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
            Research Lab - {selectedInstrument?.symbol}
          </h1>
          <p className="text-muted mt-1">
            Analyzing {selectedInstrument?.name || ""}
          </p>
        </header>

        <div className="card mb-6 p-4">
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
        </div>

        <section className="mb-8">
          <h2 className="text-xl font-semibold text-foreground mb-3">
            Historical Price Analysis
          </h2>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-4">
            <div className="card p-4">
              <p className="text-muted text-sm mb-2">Date Range</p>
              <p className="text-foreground">{dateRange.start} - {dateRange.end}</p>
            </div>
            <div className="card p-4">
              <p className="text-muted text-sm mb-2">Frequency</p>
              <p className="text-foreground">{frequency}</p>
            </div>
          </div>

          <div className="card p-4">
            <div className="chart-container h-64">
              <div className="relative h-full w-full bg-muted/30 rounded-lg flex items-center justify-center">
                <p className="text-muted text-center">Price chart will render here</p>
              </div>
            </div>
          </div>
        </section>

        <section>
          <h2 className="text-xl font-semibold text-foreground mb-3">
            Technical Indicators
          </h2>

          <div className="grid grid-cols-1 gap-4">
            {indicators.sma && (
              <div className="card p-4">
                <h3 className="text-sm font-medium text-muted mb-2">SMA (20-period)</h3>
                <p className="text-foreground">Calculation pending...</p>
              </div>
            )}
            {indicators.rsi && (
              <div className="card p-4">
                <h3 className="text-sm font-medium text-muted mb-2">RSI (14-period)</h3>
                <p className="text-foreground">Calculation pending...</p>
              </div>
            )}
            {indicators.macd && (
              <div className="card p-4">
                <h3 className="text-sm font-medium text-muted mb-2">MACD</h3>
                <p className="text-foreground">Calculation pending...</p>
              </div>
            )}
            {indicators.bb && (
              <div className="card p-4">
                <h3 className="text-sm font-medium text-muted mb-2">Bollinger Bands</h3>
                <p className="text-foreground">Calculation pending...</p>
              </div>
            )}
          </div>
        </section>

        <section className="mt-8">
          <h2 className="text-xl font-semibold text-foreground mb-3">
            Statistical Summaries
          </h2>

          <div className="grid grid-cols-1 gap-4">
            <div className="card p-4">
              <h3 className="text-sm font-medium text-muted mb-2">Return Statistics</h3>
              <p className="text-muted/60">No data selected</p>
              <p className="text-sm text-foreground">
                Select an instrument and date range
              </p>
            </div>
            <div className="card p-4">
              <h3 className="text-sm font-medium text-muted mb-2">Volatility</h3>
              <p className="text-muted/60">No data selected</p>
              <p className="text-sm text-foreground">
                Select an instrument and date range
              </p>
            </div>
          </div>
        </section>
      </div>
    </main>
  );
}