export const REGIME_LABELS: Record<string, string> = {
  bull: "Bull",
  bear: "Bear",
  sideways: "Sideways",
  volatile: "High volatility",
  mixed: "Mixed signals",
};

export const REGIME_COLORS: Record<string, string> = {
  bull: "#2f7d4f",
  bear: "#b8372f",
  sideways: "#8a8a85",
  volatile: "#c98a1b",
  mixed: "#b9b8b3",
};

export const regimeLabel = (r: string | null | undefined) => (r ? (REGIME_LABELS[r] ?? r) : "—");
