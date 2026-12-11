"use client";

import * as React from "react";

import { cn } from "@/lib/utils";

/* Tooltip - displays a tooltip when hovering over an element */
type TooltipProps = {
  children: React.ReactNode;
  text: string;
  placement?: "top" | "bottom" | "left" | "right";
  className?: string;
};

export function Tooltip({ children, text, placement = "top", className }: TooltipProps) {
  const placementClasses = {
    top: "bottom-1/2 -translate-y-1/2",
    bottom: "top-1/2 -translate-y-1/2",
    left: "right-1/2 -translate-x-1/2",
    right: "left-1/2 -translate-x-1/2",
  };

  return (
    <div className="relative inline-block" style={{ display: "inline-block" }}>
      {children}
      <span
        className={cn([
          "absolute z-10 rounded-md bg-foreground text-xs px-2 py-1.5 text-muted/90 opacity-0 transition-opacity duration-150 data-[state=]:opacity-100 data-[state=]:transition-none",
          placementClasses[placement as keyof typeof placementClasses],
        ])}
        role="tooltip"
      >
        {text}
      </span>
    </div>
  );
}