"use client";

import { cn } from "@/lib/utils";
import * as React from "react";

/* Button component with primary and secondary variants */
type ButtonProps = {
  variant?: "primary" | "secondary" | "ghost";
  size?: "sm" | "md" | "lg";
  disabled?: boolean;
  className?: string;
  asChild?: boolean;
  children?: React.ReactNode;
};

export function Button({
  variant = "primary",
  size = "md",
  disabled = false,
  className,
  asChild = false,
  children,
}: ButtonProps) {
  const variants = {
    primary: "bg-accent text-white hover:bg-accent/90",
    secondary: "bg-muted text-foreground hover:bg-muted/80",
    ghost: "hover:bg-accent/20 text-accent",
  };

  const sizes = {
    sm: "h-8 py-1 text-sm rounded-md",
    md: "h-10 py-2 text-base rounded-md",
    lg: "h-12 py-3 text-lg rounded-md",
  };

  const Comp = asChild ? "span" : "button";

  return (
    <Comp
      type="button"
      disabled={disabled}
      className={cn([
        `inline-flex items-center justify-center rounded-md ${sizes[size]}`,
        variants[variant],
        disabled && "opacity-50 pointer-events-none",
        className,
      ])}
    >
      {children}
    </Comp>
  );
}

/* Allow JSX spread */
Button.displayName = "Button";