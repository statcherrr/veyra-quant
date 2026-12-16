const LABELS: Record<string, string> = {
  ma_crossover: "MA Crossover",
  momentum: "Momentum",
  mean_reversion: "Mean Reversion",
  rsi: "RSI",
  bollinger: "Bollinger Bands",
  breakout: "Breakout",
  buy_hold: "Buy and Hold",
};

export function strategyLabel(name: string | null | undefined): string {
  if (!name) return "—";
  return (
    LABELS[name] ??
    name
      .split("_")
      .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
      .join(" ")
  );
}
