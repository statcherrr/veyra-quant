"use client";

import { cn } from "@/lib/utils";

/* Delta pill - green for positive P&L, red for losses */
type DeltaProps = {
  value: number;
  className?: string;
};

export function Delta({ value, className }: DeltaProps) {
  const isPositive = value >= 0;
  const colorClass = isPositive ? "text-positive" : "text-negative";
  const bgClass = isPositive ? "bg-positive/10" : "bg-negative/10";

  return (
    <div className={cn([
      "inline-flex items-center rounded-full px-3 py-1.5 text-xs font-medium",
      bgClass,
      colorClass,
      className,
    ])}>
      <svg
        width="10"
        height="10"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
      >
        <path d="M5 12h14M12 5l7 7-7 7" />
      </svg>
      {value >= 0 ? `+${value.toFixed(2)}%` : `${value.toFixed(2)}%`}
      <span>{value >= 0 ? "+" : ""}{value.toFixed(2)}%</span>
    </div>
  );
}