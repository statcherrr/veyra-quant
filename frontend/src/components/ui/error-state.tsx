"use client";

import * as React from "react";
import { cn } from "@/lib/utils";

/* ErrorState - shows error message with retry option */
type ErrorStateProps = {
  title?: string;
  description: string;
  retry?: string;
  onRetry?: () => void;
  className?: string;
  children?: React.ReactNode;
};

export function ErrorState({ title, description, retry = "Retry", onRetry, className, children }: ErrorStateProps) {
  return (
    <div className={cn(["p-8 text-center", className])}>
      {children}
      <h2 className="text-xl font-semibold text-negative mb-2">{title || "Error"}</h2>
      <p className="text-muted/60 mb-6">{description}</p>

      {retry && onRetry && (
        <button onClick={onRetry} className="btn btn-primary">
          {retry}
        </button>
      )}
    </div>
  );
}