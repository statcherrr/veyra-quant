"use client";

import { cn } from "@/lib/utils";

/* EmptyState - shows truthful message when no data is available */
type EmptyStateProps = {
  title?: string;
  description?: string;
  icon?: React.ComponentType<{ className?: string }>;
  className?: string;
  CTAText?: string;
  onCTA?: () => void;
};

export function EmptyState({
  title = "No instruments loaded",
  description,
  icon: IconComponent,
  className,
  CTAText = "Try adjusting filters",
  onCTA,
}: EmptyStateProps) {
  return (
    <div className={cn(["p-8 text-center", className])}>
      {IconComponent && (
        <div className="w-16 h-16 mx-auto rounded-full flex items-center justify-center mb-4 bg-muted/50">
          <IconComponent className="w-8 h-8 text-muted" />
        </div>
      )}

      <h2 className="text-xl font-semibold text-muted mb-2">{title}</h2>
      {description && <p className="text-muted/60 mb-6">{description}</p>}

      {CTAText && onCTA && (
        <button onClick={onCTA} className="btn btn-primary mt-auto">
          {CTAText}
        </button>
      )}
    </div>
  );
}