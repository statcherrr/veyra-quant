"use client"
/*! tailwindcss 4.3.3 | MIT License | https://tailwindcss.com */
import { useState, useEffect, useRef } from "react";
import { fetchPaginated, fetchPost } from "@/lib/api";

export default function Backtesting() {
  // Safely parse query parameters (works in both server and client contexts)
  function getQueryParam(name: string, defaultValue: string): string {
    // Server-side: return default during initial render
    if (typeof window === "undefined") return defaultValue;
    // Client-side: parse from URL
    const searchParams = new URLSearchParams(window.location.search);
    return searchParams.get(name) || defaultValue;
  }
  const strategyParam = getQueryParam("strategy", "ma_crossover");
  const instrumentParam = getQueryParam("instrument", "");
  const capitalParam = getQueryParam("capital", "100000");
  const frequencyParam = getQueryParam("frequency", "daily");

  const [instruments, setInstruments] = useState<any[]>([]);
  const [selectedInstrument, setSelectedInstrument] = useState<any | null>(null);
  const [selectedStrategy, setSelectedStrategy] = useState<string>(strategyParam || "ma_crossover");
  const [capital, setCapital] = useState(Number(capitalParam) || 100000);
  const [frequency, setFrequency] = useState(frequencyParam || "daily");
  const [dateRange, setDateRange] = useState<{ start: string; end: string }>(
    {
      start: "2026-01-01",
      end: "2026-12-31",
    },
  );
  const [isRunning, setIsRunning] = useState(false);
  const [backtestResult, setBacktestResult] = useState<any>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    async function loadData() {
      try {
        // Fetch instruments
        const marketsData = await fetchPaginated<any>("/markets/");
        setInstruments(marketsData.items);

        // Select instrument if provided in URL
        if (instrumentParam && instruments.length > 0) {
          const inst = instruments.find((i: any) => i.symbol === instrumentParam);
          if (inst) setSelectedInstrument(inst);
        } else if (instruments.length > 0 && !selectedInstrument) {
          setSelectedInstrument(instruments[0]);
        }

        setIsLoading(false);
      } catch (err) {
        console.error("Backtesting load error:", err);
        setError(err instanceof Error ? err.message : "Unknown error");
        setIsLoading(false);
      }
    }

    loadData();
  }, [selectedInstrument]);

  // Strategy configs for parameter display
  const strategyConfigs: Record<string, {
    name: string;
    description: string;
    parameters: any[];
  }> = {
    "ma_crossover": {
      name: "Moving Average Crossover",
      description: "Crosses short and long moving averages to generate signals",
      parameters: [
        { name: "short_window", label: "Short MA Window", type: "number", value: 10, min: 1, max: 50 },
        { name: "long_window", label: "Long MA Window", type: "number", value: 30, min: 1, max: 200 },
      ],
    },
    "momentum": {
      name: "Momentum",
      description: "Momentum strategy based on price changes",
      parameters: [
        { name: "lookback", label: "Lookback Period", type: "number", value: 20, min: 1, max: 100 },
      ],
    },
    "mean_reversion": {
      name: "Mean Reversion",
      description: "Bets on price returning to mean",
      parameters: [
        { name: "window", label: "Lookback Window", type: "number", value: 20, min: 1, max: 100 },
        { name: "deviation", label: "Deviation Threshold", type: "number", value: 2, min: 1, max: 5 },
      ],
    },
    "rsi": {
      name: "RSI Strategy",
      description: "RSI mean reversion or momentum approach",
      parameters: [
        { name: "period", label: "RSI Period", type: "number", value: 14, min: 1, max: 50 },
        { name: "oversold", label: "Oversold Level", type: "number", value: 30, min: 0, max: 50 },
        { name: "overbought", label: "Overbought Level", type: "number", value: 70, min: 50, max: 100 },
      ],
    },
    "bollinger": {
      name: "Bollinger Band",
      description: "Mean reversion using Bollinger Band width",
      parameters: [
        { name: "window", label: "Moving Average Window", type: "number", value: 20, min: 1, max: 100 },
        { name: "num_std", label: "Num Standard Deviations", type: "number", value: 2, min: 1, max: 5 },
      ],
    },
    "breakout": {
      name: "Breakout",
      description: "Trades on price breaking above resistance",
      parameters: [
        { name: "lookback", label: "Lookback Period", type: "number", value: 20, min: 1, max: 100 },
        { name: "breakout_type", label: "Breakout Type", type: "select", options: ["above", "below"] },
      ],
    },
    "buy_hold": {
      name: "Buy & Hold",
      description: "Baseline benchmark - buy and hold asset",
      parameters: [],
    },
  };

  const [transactionCost, setTransactionCost] = useState(0);
  const [slippage, setSlippage] = useState(0);
  const [includeCosts, setIncludeCosts] = useState(true);

  // Check if we have required inputs
  const hasRequiredInputs = selectedInstrument && selectedStrategy;

  const runBacktest = async () => {
    setIsRunning(true);
    setError(null);
    
    try {
      // Validate required inputs
      if (!selectedInstrument || !selectedStrategy) {
        throw new Error("Please select an instrument and strategy");
      }

      const result = await fetchPost<any, any>("/backtesting/", {
          instrument_id: selectedInstrument.id,
          strategy_id: selectedStrategy === "ma_crossover" ? 1 : 
                    selectedStrategy === "momentum" ? 2 :
                    selectedStrategy === "mean_reversion" ? 3 :
                    selectedStrategy === "rsi" ? 4 :
                    selectedStrategy === "bollinger" ? 5 :
                    selectedStrategy === "breakout" ? 6 : 7,
          start_date: dateRange.start,
          end_date: dateRange.end,
          initial_capital: capital,
          frequency: frequency,
          transaction_cost: transactionCost,
          slippage: slippage,
        });
      setBacktestResult(result);
    } catch (err) {
      console.error("Backtest error:", err);
      setError(err instanceof Error ? err.message : "Unknown error");
    } finally {
      setIsRunning(false);
    }
  };

  if (isLoading) {
    return (
      <main className="min-h-screen bg-background p-8">
        <div className="max-w-7xl mx-auto">
          <div className="flex items-center justify-center py-12">
            <div className="inline-block animate-spin rounded-full h-8 w-8 border-b-2 border-accent"></div>
            <p className="mt-4 text-sm text-muted">Loading backtesting...</p>
          </div>
        </div>
      </main>
    );
  }

  if (error) {
    return (
      <main className="min-h-screen p-8">
        <div className="max-w-7xl mx-auto text-center">
          <p className="text-negative text-lg mb-4">Error loading backtesting</p>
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
            Backtesting
          </h1>
          <p className="text-muted mt-1">
            Historical backtest execution through the quant engine
          </p>
        </header>

        {/* Configuration Form */}
        <section className="card mb-6 p-6">
          <h2 className="text-xl font-semibold text-foreground mb-4">
            Backtest Configuration
          </h2>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              runBacktest();
            }}
          >
            {/* Instrument Selection */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-4">
              <div>
                <label className="block text-sm text-muted mb-1">
                  Select Instrument
                </label>
                <select
                  value={selectedInstrument?.symbol || ""}
                  onChange={(e) => setSelectedInstrument(
                    instruments.find((i: any) => i.symbol === e.target.value) || null
                  )}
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

              <div>
                <label className="block text-sm text-muted mb-1">
                  Strategy
                </label>
                <select
                  value={selectedStrategy}
                  onChange={(e) => setSelectedStrategy(e.target.value)}
                  className="select"
                >
                  <option value="ma_crossover">Moving Average Crossover</option>
                  <option value="momentum">Momentum</option>
                  <option value="mean_reversion">Mean Reversion</option>
                  <option value="rsi">RSI Strategy</option>
                  <option value="bollinger">Bollinger Band</option>
                  <option value="breakout">Breakout</option>
                  <option value="buy_hold">Buy & Hold</option>
                </select>
              </div>
            </div>

            {/* Date Range */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-4">
              <div>
                <label className="block text-sm text-muted mb-1">
                  Start Date
                </label>
                <input
                  type="date"
                  value={dateRange.start}
                  onChange={(e) => 
                    setDateRange({ start: e.target.value, end: dateRange.end })}
                  className="input"
                />
              </div>
              <div>
                <label className="block text-sm text-muted mb-1">
                  End Date
                </label>
                <input
                  type="date"
                  value={dateRange.end}
                  onChange={(e) => 
                    setDateRange({ start: dateRange.start, end: e.target.value })}
                  className="input"
                />
              </div>
            </div>

            {/* Capital */}
            <div>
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

            {/* Transaction Costs */}
            <div className="mb-4">
              <label className="block text-sm text-muted mb-1">
                Transaction Cost (%)
              </label>
              <input
                type="number"
                value={transactionCost}
                onChange={(e) => setTransactionCost(Number(e.target.value))}
                min="0"
                max="10"
                step="0.01"
                className="input"
                placeholder="e.g., 0.1 for 0.1%"
              />
              <p className="text-xs text-muted ml-2">
                Per-trade transaction cost as percentage
              </p>
            </div>

            {/* Slippage */}
            <div>
              <label className="block text-sm text-muted mb-1">
                Slippage (%)
              </label>
              <input
                type="number"
                value={slippage}
                onChange={(e) => setSlippage(Number(e.target.value))}
                min="0"
                max="10"
                step="0.01"
                className="input"
                placeholder="e.g., 0.1 for 0.1%"
              />
              <p className="text-xs text-muted ml-2">
                Expected slippage as percentage
              </p>
            </div>

            {/* Execution Settings */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-6">
              <div>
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
              <div>
                <label className="block text-sm text-muted mb-1">
                  Include Trading Costs
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={includeCosts}
                    onChange={(e) => setIncludeCosts(e.target.checked)}
                    className="checkbox"
                  />
                  <span>Include transaction costs and slippage</span>
                </label>
              </div>
            </div>

            <button
              type="submit"
              disabled={!hasRequiredInputs}
              className="btn btn-primary w-full"
            >
              {isRunning ? "Running Backtest..." : "Run Backtest"}
            </button>
          </form>
        </section>

        {/* Results Section */}
        {backtestResult && (
          <section>
            <div className="grid grid-cols-1 gap-6">
              {/* Equity Curve */}
              <div className="card p-6">
                <h2 className="text-xl font-semibold text-foreground mb-3">
                  Equity Curve
                </h2>
                <div className="chart-container h-64 rounded-lg mb-4">
                  {/* Equity curve canvas */}
                  <div
                    className="relative h-full w-full bg-muted/30 rounded-lg flex items-center justify-center min-h-[200px]"
                  >
                    <p className="text-muted text-center py-8">
                      Equity curve will render here
                    </p>
                    <svg
                      className="absolute top-4 left-4 w-12 h-12 text-accent"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth=""
                    >
                      <path d="M3 5h2v7H3zM3 13h6v7H3zM3 21h10v5H3z"></path>
                    </svg>
                  </div>
                </div>
                <p className="text-muted text-sm mt-2">
                  Total Return: <span className="font-medium text-positive">—</span>
                </p>
              </div>

              {/* Performance Metrics */}
              <div className="card p-6">
                <h2 className="text-xl font-semibold text-foreground mb-3">
                  Performance Statistics
                </h2>
                
                <div className="grid grid-cols-2 gap-3 mb-4">
                  <div>
                    <p className="text-muted text-xs uppercase tracking-wider">Total Return</p>
                    <p className="text-2xl font-bold text-foreground">—</p>
                  </div>
                  <div>
                    <p className="text-muted text-xs uppercase tracking-winner">Annualized</p>
                    <p className="text-2xl font-bold text-foreground">—</p>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <p className="text-muted text-xs uppercase tracking-winner">Sharpe Ratio</p>
                    <p className="text-2xl font-bold text-foreground">—</p>
                  </div>
                  <div>
                    <p className="text-muted text-xs uppercase tracking-winner">Sortino Ratio</p>
                    <p className="text-2xl font-bold text-foreground">—</p>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <p className="text-muted text-xs uppercase tracking-winner">Max Drawdown</p>
                    <p className="text-2xl font-bold text-negative">—</p>
                  </div>
                  <div>
                    <p className="text-muted text-xs uppercase tracking-winner">Volatility</p>
                    <p className="text-2xl font-bold text-foreground">—</p>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <p className="text-muted text-xs uppercase tracking-winner">Total Trades</p>
                    <p className="text-2xl font-bold">—</p>
                  </div>
                  <div>
                    <p className="text-muted text-xs uppercase tracking-winner">Win Rate</p>
                    <p className="text-2xl font-bold text-positive">—</p>
                  </div>
                </div>
              </div>
            </div>

            {/* Trade History */}
            <div className="card p-6">
              <h2 className="text-xl font-semibold text-foreground mb-3">
                Trade History
              </h2>
              
              <div className="overflow-x-auto">
                <table className="w-full min-w-md">
                  <thead>
                    <tr>
                      <th className="text-left text-xs font-medium text-muted uppercase tracking-wider">
                        Entry Date
                      </th>
                      <th className="text-left text-xs font-medium text-muted uppercase tracking-wider">
                        Exit Date
                      </th>
                      <th className="text-left text-xs font-medium text-muted uppercase tracking-wider">
                        Symbol
                      </th>
                      <th className="text-left text-xs font-medium text-muted uppercase tracking-wider">
                        Side
                      </th>
                      <th className="text-left text-xs font-medium text-muted uppercase tracking-wider">
                        PnL
                      </th>
                      <th className="text-left text-xs font-medium text-muted uppercase tracking-wider">
                        PnL %
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr>
                      <td colSpan={6} className="text-center py-8 text-muted">
                        No trades recorded. Backtest may still be executing.
                        </td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>
          </section>
        )}

        {/* No results yet message */}
        {!backtestResult && hasRequiredInputs && (
          <div className="card p-8 text-center">
            <h2 className="text-xl font-semibold text-muted mb-3">
              Configure and Run Backtest
            </h2>
            <p className="text-muted mb-4">
              Set the backtest parameters above and click "Run Backtest" to execute
              a historical backtest through the quant engine.
            </p>
            <p className="text-sm text-muted">
              <strong>Note:</strong> Backtest execution may take a moment. Results
              include equity curve, trade history, and performance metrics.
            </p>
          </div>
        )}
        {!backtestResult && !hasRequiredInputs && (
          <div className="card p-8 text-center">
            <h2 className="text-xl font-semibold text-muted mb-3">
              Select Parameters
            </h2>
            <p className="text-muted mb-4">
              Please select an instrument and strategy to run a backtest.
            </p>
          </div>
        )}
      </div>
    </main>
  );
}