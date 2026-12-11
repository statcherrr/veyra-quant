"use client";

import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
} from "recharts";
import { useState } from "react";

/* Themed PillBar (bar chart) wrapper */
type PillBarProps = {
  data: { name: string; value: number }[];
  dataKey: "value";
  className?: string;
};

export function PillBar({ data, dataKey, className }: PillBarProps) {
  return (
    <ResponsiveContainer className="h-64" width="100%" height={400}>
      <BarChart
        data={data}
        margin={{ top: 20, right: 30, left: 0, bottom: 0 }}
      >
        <XAxis dataKey="name" stroke="var(--border)" label={false} />
        <YAxis stroke="var(--border)" label={false} />

        <Bar
          dataKey={dataKey}
          fill="var(--accent)"
          stroke="var(--accent)"
          barSize={12}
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
      </BarChart>
    </ResponsiveContainer>
  );
}