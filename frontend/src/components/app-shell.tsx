"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { useTheme } from "next-themes";
import {
  Bell, ChevronDown, CircleHelp, Moon, Settings, Sun, Activity,
} from "lucide-react";

const PRIMARY = [
  { href: "/", label: "Overview" },
  { href: "/markets", label: "Markets" },
  { href: "/strategy-builder", label: "Strategy Builder" },
  { href: "/backtesting", label: "Backtesting" },
  { href: "/risk-analytics", label: "Risk Analytics" },
];
const MORE = [
  { href: "/regime-explorer", label: "Regime Explorer" },
  { href: "/research-lab", label: "Research Lab" },
  { href: "/experiments", label: "Experiments" },
  { href: "/compare", label: "Compare" },
];

function isActive(pathname: string, href: string) {
  return href === "/" ? pathname === "/" : pathname.startsWith(href);
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { resolvedTheme, setTheme } = useTheme();
  const [mounted, setMounted] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  useEffect(() => setMounted(true), []);

  const moreActive = MORE.some((i) => isActive(pathname, i.href));
  const dark = mounted && resolvedTheme === "dark";

  const dockBtn =
    "relative flex size-10 items-center justify-center rounded-full text-ink-foreground/70 transition hover:bg-white/10 hover:text-ink-foreground";

  return (
    <div className="min-h-screen">
      <header className="fixed inset-x-0 top-0 z-40 bg-background/85 px-4 pb-3 pt-4 backdrop-blur md:px-8">
        <div className="mx-auto flex max-w-[1600px] items-center justify-between gap-4">
          <Link href="/" className="flex shrink-0 items-center gap-3">
            <span className="flex size-11 items-center justify-center rounded-2xl bg-ink text-ink-foreground">
              <Activity className="size-5" />
            </span>
            <span className="hidden text-lg font-semibold tracking-tight sm:block">
              Veyra Quant
            </span>
          </Link>

          <nav className="relative flex max-w-full items-center gap-1 rounded-full border border-border bg-card/80 p-1.5 shadow-soft backdrop-blur">
            {PRIMARY.map((item) => {
              const active = isActive(pathname, item.href);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`whitespace-nowrap rounded-full px-4 py-2 text-sm font-medium transition ${
                    active
                      ? "bg-ink text-ink-foreground"
                      : "text-foreground/80 hover:bg-card-muted"
                  }`}
                >
                  {item.label}
                </Link>
              );
            })}
            <div className="relative">
              <button
                onClick={() => setMoreOpen((o) => !o)}
                className={`flex items-center gap-1 whitespace-nowrap rounded-full px-4 py-2 text-sm font-medium transition ${
                  moreActive
                    ? "bg-ink text-ink-foreground"
                    : "text-foreground/80 hover:bg-card-muted"
                }`}
              >
                More <ChevronDown className="size-4" />
              </button>
              {moreOpen && (
                <div
                  className="absolute right-0 top-full z-50 mt-2 w-48 rounded-2xl border border-border bg-card p-1.5 shadow-soft"
                  onMouseLeave={() => setMoreOpen(false)}
                >
                  {MORE.map((item) => (
                    <Link
                      key={item.href}
                      href={item.href}
                      onClick={() => setMoreOpen(false)}
                      className={`block rounded-xl px-3 py-2 text-sm ${
                        isActive(pathname, item.href)
                          ? "bg-ink text-ink-foreground"
                          : "hover:bg-card-muted"
                      }`}
                    >
                      {item.label}
                    </Link>
                  ))}
                </div>
              )}
            </div>
          </nav>

          <div className="hidden size-11 shrink-0 items-center justify-center rounded-full border border-border bg-card-muted text-sm font-semibold md:flex">
            VQ
          </div>
        </div>
      </header>

      <aside
        aria-label="Utility dock"
        className="fixed bottom-4 left-1/2 z-40 flex -translate-x-1/2 items-center gap-1 rounded-full bg-ink p-2 shadow-soft md:top-1/2 md:bottom-auto md:left-4 md:-translate-y-1/2 md:translate-x-0 md:flex-col md:py-4"
      >
        <button className={dockBtn} title="Settings" aria-label="Settings">
          <Settings className="size-5" />
        </button>
        <button className={dockBtn} title="Help" aria-label="Help">
          <CircleHelp className="size-5" />
        </button>
        <button className={dockBtn} title="Notifications" aria-label="Notifications">
          <Bell className="size-5" />
          <span className="absolute right-2.5 top-2.5 size-2 rounded-full bg-negative" />
        </button>
        <span className="mx-1 h-6 w-px bg-white/15 md:mx-0 md:my-1 md:h-px md:w-6" />
        <button
          className={dockBtn}
          title="Toggle theme"
          aria-label="Toggle theme"
          onClick={() => setTheme(dark ? "light" : "dark")}
        >
          {mounted ? (
            dark ? <Sun className="size-5" /> : <Moon className="size-5" />
          ) : (
            <span className="size-5" />
          )}
        </button>
      </aside>

      <main className="mx-auto max-w-[1600px] px-4 pb-28 pt-28 md:pb-12 md:pl-24 md:pr-8">
        {children}
      </main>
    </div>
  );
}
