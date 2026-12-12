"use client";

import * as React from "react";

import { cn } from "@/lib/utils";

/* Skeleton loading state component */
type SkeletonProps = {
  width?: string | number;
  height?: string | number;
  className: string
  rounded?: boolean;
  children?: React.ReactNode;
};

export function Skeleton({ width = "100%", height = "1rem", className, rounded = true }: SkeletonProps) {
  const size = rounded ? "rounded-lg" : "";
  const dimensions = `width:${typeof width === "number" ? `${width}px` : width}; height:${typeof height === "number" ? `${height}px` : height}`;

  return (
    <div className={cn(["skeleton", size, className])} style={{ backgroundColor: "hsl(var(--muted))", ...(dimensions ? { dimensions } : {}) }} />
  );
}

/* Skeleton with specific shapes */
export function SkeletonAvatar(size = "40") {
  return <Skeleton width={size} height={size} rounded={false} className={""} />;
}

export function SkeletonLine(width = "100%", height = "1.25rem") {
  return <Skeleton width={width} height={height} rounded={false} className={""} />;
}