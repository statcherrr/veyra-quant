"use client";

import * as React from "react";

import { cn } from "@/lib/utils";

/* Segmented control - allows selecting one option from a set */
type SegmentedControlProps = {
  options: { value: string; label: string }[];
  value: string;
  onChange: (value: string) => void;
  className?: string;
  children?: React.ReactNode;
};

export function SegmentedControl({ options, value, onChange, className }: SegmentedControlProps) {
  return (
    <div className={cn(["grid grid-cols-2 gap-2", className])}>
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          onClick={() => onChange(option.value)}
          className={"flex-1 rounded-md border border-border px-3 py-1.5 text-sm font-medium transition-colors" + (value === option.value ? " bg-accent text-white" : " text-muted hover:bg-accent/5")}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}