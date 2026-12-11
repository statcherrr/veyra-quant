"use client";

import { cn } from "@/lib/utils";
import { Card } from "./card";
import { Delta } from "./delta";

/* KPI Card - displays a key metric with label, value, and optional delta */
type KpiCardProps = {
  label: string;
  value: string | number;
  delta?: number;
  subtitle?: string;
  className?: string;
};

export function KpiCard({ label, value, delta, subtitle, className }: KpiCardProps) {
  const deltaRender = delta !== undefined ? (
    <Delta value={delta} />
  ) : null;

  return (
    <Card variant="light" className={className}>
      <div className="p-5">
        <p className="text-xs font-medium text-muted uppercase tracking-wider">{label}</p>
        <p className="text-2xl font-bold text-foreground">{typeof value === "number" ? `$${value.toLocaleString()}` : value}</p>
        {deltaRender}
        {subtitle && <p className="text-muted text-sm mt-1">{subtitle}</p>}
      </div>
    </Card>
  );
}