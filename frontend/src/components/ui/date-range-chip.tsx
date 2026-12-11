"use client";

import { cn } from "@/lib/utils";

/* Date range chip - allows selecting a date range preset */
type DateRangeChipProps = {
  options: { value: string; label: string }[];
  value: string;
  onChange: (value: string) => void;
  className?: string;
};

export function DateRangeChip({ options, value, onChange, className }: DateRangeChipProps) {
  return (
    <div className={cn(["grid grid-cols-2 gap-2", className])}>
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          onClick={() => onChange(option.value)}
          className={"rounded-full px-3 py-1.5 text-sm font-medium transition-colors border border-border" + (option.value === value ? " bg-accent text-white" : " text-muted hover:bg-accent/5")}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}