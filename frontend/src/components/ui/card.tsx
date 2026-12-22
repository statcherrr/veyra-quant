type Variant = "white" | "muted" | "dark";

const styles: Record<Variant, string> = {
  white: "glass text-foreground",
  muted: "glass-muted text-foreground",
  dark: "glass-ink text-ink-foreground",
};

export function Card({
  variant = "white",
  className,
  ...props
}: React.HTMLAttributes<HTMLDivElement> & { variant?: Variant }) {
  return (
    <div
      className={["rounded-3xl p-6", styles[variant], className].filter(Boolean).join(" ")}
      {...props}
    />
  );
}
