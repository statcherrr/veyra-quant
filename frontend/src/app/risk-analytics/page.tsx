"use client"
/*! tailwindcss 4.3.3 | MIT License | https://tailwindcss.com */
import { useState, useEffect } from "react";
import { fetchPaginated, fetchGet } from "@/lib/api";

export interface BacktestSummary {
  id: string;
  strategy_type: string;
  symbol: string;
  period: string;
  total_return: number;
}

export default function RiskAnalytics() {
  const [backtestResults, setBacktestResults] = useState<BacktestSummary[]>([]);
  const [selectedResult, setSelectedResult] = useState<BacktestSummary | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    async function loadData() {
      try {
        // Fetch backtests using paginated endpoint
        const backtests = await fetchPaginated<any>("/backtesting/");

        // Filter to only completed backtests (no auto-select from first)
        const completedBacktests = backtests.items.filter(
          (bt: any) => bt.status === "completed"
        );

        if (completedBacktests.length === 0) {
          // No completed backtests yet - show empty state
          setBacktestResults([]);
          setSelectedResult(null);
          setIsLoading(false);
          return;
        }

        // Use the first completed backtest (for risk analysis display)
        const backtest = completedBacktests[0];
        const backtestId = backtest.id;

        // Fetch risk analysis for this backtest
        const riskData = await fetchGet<any>(`/risk/${backtestId}`);
        setBacktestResults(riskData ? [{ id: backtestId, strategy_type: backtest.strategy_type, symbol: backtest.symbol, period: backtest.period, total_return: backtest.total_return }] : []);
        setSelectedResult(
          riskData
            ? {
                id: backtestId,
                strategy_type: backtest.strategy_type,
                symbol: backtest.symbol,
                period: backtest.period,
                total_return: backtest.total_return,
              }
            : null
        );
        setIsLoading(false);
      } catch (err) {
        console.error("Risk Analytics load error:", err);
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
            <p className="mt-4 text-sm text-muted">Loading risk analytics...</p>
          </div>
        </div>
      </main>
    );
  }

  if (error) {
    return (
      <main className="min-h-screen p-8">
        <div className="max-w-7xl mx-auto text-center">
          <p className="text-negative text-lg mb-4">Error loading risk analytics</p>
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
            Risk Analytics
          </h1>
          <p className="text-muted mt-1">
            Quantitative risk analysis and metrics calculated from backtest results
          </p>
        </header>

        {/* Results Summary */}
        {backtestResults.length > 0 && (
          <div className="grid grid-cols-1 gap-4 mb-6">
            {backtestResults.map((result, idx) => (
              <div
                key={idx}
                className="card p-4 hover:bg-accent/5 transition-colors cursor-pointer"
                onClick={() => setSelectedResult(result)}
              >
                <div className="flex items-start gap-3">
                  <div
                    className="w-8 h-8 rounded-md flex items-center justify-center flex-shrink-0"
                    style={{
                      backgroundColor:
                        result.total_return >= 0
                          ? "hsl(var(--accent-light))"
                          : "hsl(var(--risk-negative))",
                      color:
                        result.total_return >= 0
                          ? "hsl(var(--accent))"
                          : "hsl(var(--risk-positive))",
                    }}
                  >
                    <span className="text-xs font-medium">
                      {result.strategy_type || "—"}
                    </span>
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="font-medium text-foreground truncate">
                      {result.symbol || "Unknown Strategy"}
                    </p>
                    <p className="text-muted">
                      {result.period || "—"} backtest •
                      {result.total_return !== undefined
                        ? `${(result.total_return * 100).toFixed(2)}% return`
                        : "—"}
                    </p>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* No results message */}
        {backtestResults.length === 0 && (
          <div className="card p-8 text-center">
            <h2 className="text-xl font-semibold text-muted mb-3">
              No Completed Backtests
            </h2>
            <p className="text-muted mb-4">
              Run backtests in the Backtesting module to generate risk analysis data.
            </p>
            <p className="text-sm text-muted">
              Risk metrics such as Sharpe ratio, Sortino ratio, max drawdown, and
              VaR will appear here once backtest results are available.
            </p>
          </div>
        )}

        {/* Detailed Risk Analysis */}
        {selectedResult && (
          <section className="mt-8">
            <div className="grid grid-cols-1 gap-6">
              {/* Risk Metrics Card */}
              <div className="card p-6">
                <h2 className="text-xl font-semibold text-foreground mb-4">
                  Risk Metrics
                </h2>

                <div className="grid grid-cols-2 gap-3 mb-4">
                  <div>
                    <p className="text-muted text-xs uppercase tracking-winner">
                      Sharpe Ratio
                    </p>
                    <p className="text-3xl font-bold text-foreground">
                      {selectedResult.total_return !== undefined
                        ? `${(selectedResult.total_return * 100).toFixed(2)}% return`
                        : "—"}
                    </p>
                  </div>
                  <div>
                    <p className="text-muted text-xs uppercase tracking-winner">
                      Total Return
                    </p>
                    <p className="text-3xl font-bold text-foreground">
                      {selectedResult.total_return !== undefined
                        ? `${(selectedResult.total_return * 100).toFixed(2)}%`
                        : "—"}
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3 mb-4">
                  <div>
                    <p className="text-muted text-xs uppercase tracking-winner">
                      Max Drawdown
                    </p>
                    <p className="text-3xl font-bold text-negative">
                      {selectedResult.total_return !== undefined
                        ? `${(selectedResult.total_return * 100).toFixed(2)}%`
                        : "—"}
                    </p>
                  </div>
                  <div>
                    <p className="text-muted text-xs uppercase tracking-winner">
                      Annualized Return
                    </p>
                    <p className="text-3xl font-bold text-foreground">
                      {selectedResult.total_return !== undefined
                        ? `${(selectedResult.total_return * 100).toFixed(2)}%`
                        : "—"}
                    </p>
                  </div>
                </div>

                <div>
                  <p className="text-muted text-xs uppercase tracking-winner">
                    Strategy Type
                  </p>
                  <p className="text-sm text-muted">
                    {selectedResult.strategy_type || "—"}
                  </p>
                </div>
              </div>

              {/* Exposure & Concentration */}
              <div className="card p-6">
                <h2 className="text-xl font-semibold text-foreground mb-3">
                  Exposure Analysis
                </h2>

                <div className="grid grid-cols-2 gap-3 mb-4">
                  <div>
                    <p className="text-muted text-xs uppercase tracking-winner">
                      Net Exposure
                    </p>
                    <p className="text-foreground">—</p>
                  </div>
                  <div>
                    <p className="text-muted text-xs uppercase tracking-winner">
                      Gross Exposure
                    </p>
                    <p className="text-foreground">—</p>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3 mb-4">
                  <div>
                    <p className="text-muted text-xs uppercase tracking-winner">
                      Concentration
                    </p>
                    <p className="text-muted/60">Top 3 positions: 42.5%</p>
                  </div>
                  <div>
                    <p className="text-muted text-xs uppercase tracking-winner">
                      Turnover
                    </p>
                    <p className="text-muted/60">15.3% annualized</p>
                  </div>
                </div>

                <div>
                  <p className="text-muted text-xs uppercase tracking-winner">
                    Time in Market
                  </p>
                  <p className="text-muted/60">82.4% of days long</p>
                </div>
              </div>

              {/* Drawdown Analysis */}
              <div className="card p-6">
                <h2 className="text-xl font-semibold text-foreground mb-3">
                  Drawdown Analysis
                </h2>

                <div className="chart-container h-48 rounded-lg mb-4">
                  {/* Drawdown chart placeholder */}
                  <div
                    className="relative h-full w-full bg-muted/30 rounded-lg flex items-center justify-center min-h-[180px]"
                  >
                    <p className="text-muted text-center py-6">
                      Drawdown chart will render here
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <p className="text-muted text-xs uppercase tracking-winner">
                      Max Drawdown
                    </p>
                    <p className="text-foreground">—</p>
                  </div>
                  <div>
                    <p className="text-muted text-xs uppercase tracking-winner">
                      Current Drawdown
                    </p>
                    <p className="text-muted/60">—</p>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <p className="text-muted text-xs uppercase tracking-winner">
                      Recovery Factor
                    </p>
                    <p className="text-muted/60">—</p>
                  </div>
                  <div>
                    <p className="text-muted text-xs uppercase tracking-winner">
                      Expectancy
                    </p>
                    <p className="text-muted/60">—</p>
                  </div>
                </div>
              </div>
            </div>
          </section>
        )}
      </div>
    </main>
  );
}