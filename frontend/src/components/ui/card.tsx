import { cn } from "@/lib/utils";

type Variant = "white" | "muted" | "dark";
const styles: Record<Variant, string> = {
  white: "bg-card text-foreground border border-border",
  muted: "bg-card-muted text-foreground",
  dark: "bg-ink text-ink-foreground",
};

export function Card({
  variant = "white",
  className,
  ...props
}: React.HTMLAttributes<HTMLDivElement> & { variant?: Variant }) {
  return (
    <div
      className={cn("rounded-3xl p-6 shadow-soft", styles[variant], className)}
      {...props}
    />
  );
}
