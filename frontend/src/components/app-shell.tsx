"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { useTheme } from "next-themes";
import { Activity, Bell, ChevronDown, CircleHelp, Moon, Settings, Sun } from "lucide-react";
import { GlyphBackground } from "@/components/glyph-background";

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
    "relative flex size-10 items-center justify-center rounded-full text-ink-foreground/70 transition hover:bg-ink-foreground/15 hover:text-ink-foreground";
  const dockOff = "cursor-not-allowed opacity-45 hover:bg-transparent hover:text-ink-foreground/70";

  return (
    <div className="min-h-screen">
      <GlyphBackground />

      <div
        aria-hidden
        className="pointer-events-none fixed inset-x-0 top-0 z-30 h-28 backdrop-blur-lg"
        style={{
          WebkitMaskImage: "linear-gradient(to bottom, black 45%, transparent)",
          maskImage: "linear-gradient(to bottom, black 45%, transparent)",
        }}
      />

      <header className="pointer-events-none fixed inset-x-0 top-0 z-40 px-4 pt-4 md:px-8">
        <div className="mx-auto flex max-w-[1600px] items-center justify-between gap-4">
          <Link
            href="/"
            className="glass pointer-events-auto flex shrink-0 items-center gap-3 rounded-full py-1.5 pl-1.5 pr-5"
          >
            <span className="flex size-10 items-center justify-center rounded-full bg-ink text-ink-foreground">
              <Activity className="size-5" />
            </span>
            <span className="hidden text-base font-semibold tracking-tight sm:block">Veyra Quant</span>
          </Link>

          <nav className="glass pointer-events-auto relative flex items-center gap-1 rounded-full p-1.5">
            {PRIMARY.map((item) => {
              const active = isActive(pathname, item.href);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`whitespace-nowrap rounded-full px-4 py-2 text-sm font-medium transition ${
                    active ? "bg-ink text-ink-foreground" : "text-foreground/80 hover:bg-foreground/10"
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
                  moreActive ? "bg-ink text-ink-foreground" : "text-foreground/80 hover:bg-foreground/10"
                }`}
              >
                More <ChevronDown className="size-4" />
              </button>
              {moreOpen && (
                <div
                  className="glass-strong absolute right-0 top-full z-50 mt-2 w-52 rounded-2xl p-1.5"
                  onMouseLeave={() => setMoreOpen(false)}
                >
                  {MORE.map((item) => (
                    <Link
                      key={item.href}
                      href={item.href}
                      onClick={() => setMoreOpen(false)}
                      className={`block rounded-xl px-3 py-2 text-sm ${
                        isActive(pathname, item.href) ? "bg-ink text-ink-foreground" : "hover:bg-foreground/10"
                      }`}
                    >
                      {item.label}
                    </Link>
                  ))}
                </div>
              )}
            </div>
          </nav>

          <div className="glass pointer-events-auto hidden size-11 shrink-0 items-center justify-center rounded-full text-sm font-semibold md:flex">
            VQ
          </div>
        </div>
      </header>

      <aside
        aria-label="Utility dock"
        className="glass-ink fixed bottom-4 left-1/2 z-40 flex -translate-x-1/2 items-center gap-1 rounded-full p-2 md:top-1/2 md:bottom-auto md:left-4 md:-translate-y-1/2 md:translate-x-0 md:flex-col md:py-4"
      >
        <button className={`${dockBtn} ${dockOff}`} title="Settings: coming soon" aria-label="Settings (coming soon)" disabled>
          <Settings className="size-5" />
        </button>
        <button className={`${dockBtn} ${dockOff}`} title="Help: coming soon" aria-label="Help (coming soon)" disabled>
          <CircleHelp className="size-5" />
        </button>
        <button className={`${dockBtn} ${dockOff}`} title="Notifications: coming soon" aria-label="Notifications (coming soon)" disabled>
          <Bell className="size-5" />
        </button>
        <span className="mx-1 h-6 w-px bg-ink-foreground/20 md:mx-0 md:my-1 md:h-px md:w-6" />
        <button
          className={dockBtn}
          title="Toggle theme"
          aria-label="Toggle theme"
          onClick={() => setTheme(dark ? "light" : "dark")}
        >
          {mounted ? dark ? <Sun className="size-5" /> : <Moon className="size-5" /> : <span className="size-5" />}
        </button>
      </aside>

      <main className="relative z-10 mx-auto max-w-[1600px] px-4 pb-28 pt-28 md:pb-12 md:pl-24 md:pr-8">
        {children}
      </main>
    </div>
  );
}
