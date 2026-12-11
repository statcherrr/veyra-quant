"use client";

import { cn } from "@/lib/utils";
import { useState } from "react";

/* Themed Donut chart using simple SVG - no Recharts type issues */
type DonutProps = {
  data: { name: string; value: number }[];
  className?: string;
};

export function Donut({ data, className }: DonutProps) {
  const total = data.reduce((sum, d) => sum + d.value, 0);
const radius = 35;
  const generateArc = (startAngle: number, endAngle: number) => {
    const largeArc = endAngle - startAngle > Math.PI ? 1 : 0;
    return `M 50 50 m ${radius} 0 A ${radius} ${radius} 0 ${largeArc} 1 ${radius * Math.cos(
      endAngle
    )} ${radius * Math.sin(endAngle)}`;
  };

  return (
    <svg
      className={cn(["relative h-64 w-64", className])}
      viewBox="0 0 100 100"
      aria-label="Donut chart"
    >
      <g>
        {data.map((d, i) => {
          const startAngle =
            (Math.PI * 2 *
              data.slice(0, i).reduce((sum, c) => sum + c.value, 0)) /
            total;
          const endAngle =
            (Math.PI * 2 *
              data.slice(0, i + 1).reduce((sum, c) => sum + c.value, 0)) /
            total;
          return <path
            key={d.name}
            fill={
              i === 0
                ? "var(--positive)"
                : i === 1
                ? "var(--negative)"
                : i === 2
                ? "var(--accent)"
                : "var(--muted)"
            }
            d={generateArc(startAngle, endAngle)}
          />;
        })}
      </g>

      <g
        className="absolute inset-0 flex items-center justify-center text-center"
      >
        {data.map((d, i) => {
          const angle =
            (Math.PI * 2 *
              data.slice(0, i).reduce((sum, c) => sum + c.value, 0) +
              d.value / 2) /
            total *
            Math.PI *
            2;
          const cx = 50 + 40 * Math.cos(angle);
          const cy = 50 + 40 * Math.sin(angle);

          return (
            <g key={d.name} transform={`translate(${cx - 20}, ${cy - 12})`}>
              <text
                x="0"
                y="12"
                fontSize="10"
                fill="var(--foreground)"
              >
                {d.name}: {((d.value / total) * 100).toFixed(1)}%
              </text>
            </g>
          );
        })}
      </g>
    </svg>
  );
}