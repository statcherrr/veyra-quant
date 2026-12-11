"use client";

import {
  LineChart,
  Line,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from "recharts";
import { useState } from "react";

/* Themed Line/Area chart wrapper */
type LineAreaChartProps = {
  data: { name: string; score: number }[];
  dataKey: "score";
  name: string;
  activeDot?: boolean;
  className?: string;
};

export function LineAreaChart({
  data,
  dataKey,
  name,
  activeDot = true,
  className,
}: LineAreaChartProps) {
  return (
    <ResponsiveContainer className="h-64" width="100%" height={400}>
      <LineChart
        data={data}
        margin={{ top: 20, right: 30, left: 0, bottom: 0 }}
      >
        <CartesianGrid
          strokeDasharray="3 3"
          stroke="var(--border)"
        />

        <Line
          type="monotone"
          dataKey={dataKey}
          stroke="var(--accent)"
          fill="var(--accent-light)"
          activeDot={activeDot}
          dot={{ r: 4 }}
        />

        <Tooltip
          content={({ payload }: any) => {
            if (!payload || payload.length === 0) return null;
            return (
              <div className="recharts-tooltip">
                {payload.map((entry: any, i: number) => (
                  <div key={`${entry.name}-${i}`} className="text-sm">
                    <span className="font-medium">{entry.name}</span>: <span>{entry.value}</span>
                  </div>
                ))}
              </div>
            );
          }}
        />
      </LineChart>
    </ResponsiveContainer>
  );
}