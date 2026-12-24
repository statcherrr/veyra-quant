"use client";

import { Suspense, useEffect, useMemo, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Search } from "lucide-react";
import { Card } from "@/components/ui/card";
import { PriceChart, type Bar } from "@/components/chart/price-chart";
import { completeOnboardingStep } from "@/lib/onboarding";

type Instrument = {
  symbol: string;
  name: string;
  asset_class?: string | null;
  last_close?: number | null;
  day_change_pct?: number | null;
};

type RawBar = {
  t: string;
  open: number | null;
  high: number | null;
  low: number | null;
  close: number | null;
  volume: number | null;
};

type History = {
  bars: RawBar[];
  meta: {
    symbol: string;
    interval: string;
    range: string;
    source: string;
    fetched_at: string | null;
    bar_count: number;
  };
};

type Load<T> =
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "ok"; data: T };

async function getJson<T>(path: string): Promise<T> {
  const r = await fetch(path, { headers: { Accept: "application/json" } });
  if (!r.ok) {
    let msg = `Request failed (${r.status})`;
    try {
      const j = (await r.json()) as { detail?: unknown };
      if (typeof j.detail === "string") msg = j.detail;
    } catch {
      /* keep default message */
    }
    throw new Error(msg);
  }
  return (await r.json()) as T;
}

const isNum = (n: unknown): n is number => typeof n === "number" && Number.isFinite(n);

const fmt = (n: number) =>
  n.toLocaleString("en-US", { maximumFractionDigits: Math.abs(n) < 10 ? 4 : 2 });

function toBars(raw: RawBar[]): Bar[] {
  const map = new Map<string, Bar>();
  for (const b of raw) {
    if (!isNum(b.open) || !isNum(b.high) || !isNum(b.low) || !isNum(b.close)) continue;
    const time = b.t.slice(0, 10);
    map.set(time, {
      time,
      open: b.open,
      high: b.high,
      low: b.low,
      close: b.close,
      volume: isNum(b.volume) ? b.volume : null,
    });
  }
  return [...map.values()].sort((a, b) => (a.time < b.time ? -1 : 1));
}

function Delta({ value }: { value: number | null | undefined }) {
  if (!isNum(value)) return <span className="text-muted">—</span>;
  const up = value >= 0;
  return (
    <span
      className={`num rounded-full px-2 py-0.5 text-xs font-medium ${
        up ? "bg-positive/15 text-positive" : "bg-negative/15 text-negative"
      }`}
    >
      {up ? "+" : ""}
      {value.toFixed(2)}%
    </span>
  );
}

function Pills<T extends string>({
  value,
  options,
  onChange,
}: {
  value: T;
  options: { value: T; label: string }[];
  onChange: (v: T) => void;
}) {
  return (
    <div className="inline-flex rounded-full bg-card-muted p-1">
      {options.map((o) => (
        <button
          key={o.value}
          onClick={() => onChange(o.value)}
          className={`rounded-full px-3 py-1 text-xs font-medium transition ${
            value === o.value ? "bg-ink text-ink-foreground" : "text-foreground/70 hover:text-foreground"
          }`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

function Chip({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      onClick={onClick}
      className={`rounded-full border px-3 py-1 text-xs font-medium transition ${
        active
          ? "border-transparent bg-ink text-ink-foreground"
          : "border-border text-foreground/70 hover:bg-card-muted"
      }`}
    >
      {children}
    </button>
  );
}

const RANGES = [
  { value: "1mo", label: "1M" },
  { value: "3mo", label: "3M" },
  { value: "6mo", label: "6M" },
  { value: "1y", label: "1Y" },
  { value: "5y", label: "5Y" },
  { value: "max", label: "Max" },
] as const;

const INTERVALS = [
  { value: "1d", label: "D" },
  { value: "1wk", label: "W" },
  { value: "1mo", label: "M" },
] as const;

function MarketsContent() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const [list, setList] = useState<Load<Instrument[]>>({ status: "loading" });
  const [history, setHistory] = useState<Load<History>>({ status: "loading" });
  const [reloadKey, setReloadKey] = useState(0);
  const [addSymbol, setAddSymbol] = useState("");
  const [adding, setAdding] = useState(false);
  const [addError, setAddError] = useState<string | null>(null);
  const [recentSymbols, setRecentSymbols] = useState<string[]>([]);

  const [query, setQuery] = useState("");
  const [assetClass, setAssetClass] = useState("all");
  const [range, setRange] = useState<string>("1y");
  const [interval, setInterval] = useState<string>("1d");
  const [chartType, setChartType] = useState<"candles" | "line">("candles");
  const [sma20, setSma20] = useState(false);
  const [sma50, setSma50] = useState(false);
  const [ema20, setEma20] = useState(false);
  const [bb, setBb] = useState(false);
  const [rsiOn, setRsiOn] = useState(false);

  useEffect(() => {
    let cancelled = false;
    async function loadInstruments() {
      try {
        const json = await getJson<{ items?: Instrument[] } | Instrument[]>("/v1/markets/");
        let items = Array.isArray(json) ? json : (json.items ?? []);
        const saved = (() => {
          try {
            const parsed = JSON.parse(window.localStorage.getItem("veyra:market-history:v1") ?? "[]");
            return Array.isArray(parsed)
              ? parsed.filter((value): value is string => typeof value === "string").map((value) => value.toUpperCase()).slice(0, 30)
              : [];
          } catch {
            return [];
          }
        })();
        if (cancelled) return;
        setRecentSymbols(saved);

        // Render's free filesystem can be ephemeral. Re-register locally remembered
        // tickers if the server catalogue was reset, then reload the authoritative list.
        const existing = new Set(items.map((item) => item.symbol.toUpperCase()));
        let restored = false;
        for (const symbol of saved) {
          if (existing.has(symbol)) continue;
          try {
            const response = await fetch("/v1/markets/", {
              method: "POST",
              headers: { "Content-Type": "application/json", Accept: "application/json" },
              body: JSON.stringify({ symbol }),
            });
            if (response.ok || response.status === 409) restored = true;
          } catch {
            // Keep the local history even if the provider is temporarily unavailable.
          }
        }
        if (restored) {
          const refreshed = await getJson<{ items?: Instrument[] } | Instrument[]>("/v1/markets/");
          items = Array.isArray(refreshed) ? refreshed : (refreshed.items ?? []);
        }
        if (!cancelled) setList({ status: "ok", data: items });
      } catch (e) {
        if (!cancelled) setList({ status: "error", message: (e as Error).message });
      }
    }
    void loadInstruments();
    return () => {
      cancelled = true;
    };
  }, [reloadKey]);

  const instruments = list.status === "ok" ? list.data : [];
  const symbol = searchParams.get("symbol") ?? instruments[0]?.symbol ?? null;
  const selected = instruments.find((i) => i.symbol === symbol) ?? null;

  useEffect(() => {
    if (!symbol) return;
    let cancelled = false;
    setHistory({ status: "loading" });
    getJson<History>(
      `/v1/markets/${encodeURIComponent(symbol)}/history?interval=${interval}&range=${range}`,
    )
      .then((data) => {
        if (!cancelled) { setHistory({ status: "ok", data }); if (data.bars.length > 0) completeOnboardingStep("1"); }
      })
      .catch((e: Error) => {
        if (!cancelled) setHistory({ status: "error", message: e.message });
      });
    return () => {
      cancelled = true;
    };
  }, [symbol, interval, range, reloadKey]);

  const bars = useMemo(
    () => (history.status === "ok" ? toBars(history.data.bars) : []),
    [history],
  );

  const classes = useMemo(
    () => ["all", ...new Set(instruments.map((i) => i.asset_class).filter((c): c is string => !!c))],
    [instruments],
  );

  const filtered = instruments
    .filter((i) => {
      const q = query.trim().toLowerCase();
      const matchQ = !q || i.symbol.toLowerCase().includes(q) || i.name.toLowerCase().includes(q);
      const matchC = assetClass === "all" || i.asset_class === assetClass;
      return matchQ && matchC;
    })
    .sort((a, b) => {
      const ai = recentSymbols.indexOf(a.symbol.toUpperCase());
      const bi = recentSymbols.indexOf(b.symbol.toUpperCase());
      if (ai === -1 && bi === -1) return a.symbol.localeCompare(b.symbol);
      if (ai === -1) return 1;
      if (bi === -1) return -1;
      return ai - bi;
    });

  const last = bars[bars.length - 1];
  const prev = bars[bars.length - 2];
  const change = last && prev && prev.close !== 0 ? ((last.close - prev.close) / prev.close) * 100 : null;

  const select = (s: string) => {
    const normalized = s.trim().toUpperCase();
    setRecentSymbols((current) => {
      const next = [normalized, ...current.filter((item) => item !== normalized)].slice(0, 30);
      try {
        window.localStorage.setItem("veyra:market-history:v1", JSON.stringify(next));
      } catch {
        // The market chart still works when browser storage is unavailable.
      }
      return next;
    });
    router.replace(`${pathname}?symbol=${encodeURIComponent(normalized)}`, { scroll: false });
  };

  async function addInstrument() {
    const symbol = addSymbol.trim().toUpperCase();
    if (!symbol) return;
    setAdding(true);
    setAddError(null);
    try {
      const r = await fetch("/v1/markets/", {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({ symbol }),
      });
      const body: unknown = await r.json().catch(() => null);
      if (!r.ok) {
        const detail = (body as { detail?: unknown } | null)?.detail;
        throw new Error(typeof detail === "string" ? detail : `Request failed (${r.status})`);
      }
      completeOnboardingStep("1");
      setAddSymbol("");
      setQuery("");
      setAssetClass("all");
      setReloadKey((k) => k + 1);
      select(symbol);
    } catch (e) {
      setAddError((e as Error).message);
    } finally {
      setAdding(false);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-4xl font-semibold tracking-tight">Markets</h1>
        <p className="mt-1 text-sm text-muted">Historical prices and technical indicators</p>
      </div>

      <div className="grid gap-6 lg:grid-cols-[340px_1fr]">
        <Card variant="white" className="p-4">
          <div className="relative mb-3">
            <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search symbol or name"
              className="w-full rounded-full border border-border bg-card-muted py-2 pl-9 pr-3 text-sm outline-none placeholder:text-muted focus:border-accent"
            />
          </div>
          <div className="mb-3 flex flex-wrap gap-1.5">
            {classes.map((c) => (
              <Chip key={c} active={assetClass === c} onClick={() => setAssetClass(c)}>
                {c === "all" ? "All" : c}
              </Chip>
            ))}
          </div>

          <form
            className="mb-3 flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              void addInstrument();
            }}
          >
            <input
              value={addSymbol}
              onChange={(e) => setAddSymbol(e.target.value)}
              placeholder="Add ticker, e.g. NVDA"
              maxLength={15}
              className="num min-w-0 flex-1 rounded-full border border-border bg-card px-3 py-2 text-sm uppercase outline-none placeholder:normal-case placeholder:text-muted focus:border-accent"
            />
            <button
              type="submit"
              disabled={adding || !addSymbol.trim()}
              className="rounded-full bg-ink px-4 py-2 text-sm font-semibold text-ink-foreground disabled:opacity-50"
            >
              {adding ? "Checking…" : "Add"}
            </button>
          </form>
          {addError && <p className="mb-3 rounded-xl bg-negative/10 p-2 text-xs text-negative">{addError}</p>}

          {list.status === "loading" && <div className="h-40 animate-pulse rounded-2xl bg-card-muted" />}
          {list.status === "error" && (
            <div className="rounded-2xl bg-negative/10 p-4 text-sm text-negative">
              Could not load instruments: {list.message}
              <button onClick={() => setReloadKey((k) => k + 1)} className="ml-2 underline">
                Retry
              </button>
            </div>
          )}
          {list.status === "ok" && filtered.length === 0 && (
            <p className="p-4 text-center text-sm text-muted">No instruments match.</p>
          )}
          <ul className="max-h-[620px] space-y-1 overflow-y-auto">
            {filtered.map((i) => (
              <li key={i.symbol}>
                <button
                  onClick={() => select(i.symbol)}
                  className={`flex w-full items-center justify-between rounded-2xl px-3 py-2.5 text-left transition ${
                    i.symbol === symbol ? "bg-ink text-ink-foreground" : "hover:bg-card-muted"
                  }`}
                >
                  <span>
                    <span className="num block text-sm font-semibold">{i.symbol}</span>
                    <span className={`block text-xs ${i.symbol === symbol ? "opacity-70" : "text-muted"}`}>
                      {i.name}
                    </span>
                  </span>
                  <span className="text-right">
                    <span className="num block text-sm">{isNum(i.last_close) ? fmt(i.last_close) : "—"}</span>
                    {i.symbol !== symbol && <Delta value={i.day_change_pct} />}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </Card>

        <Card variant="white" className="p-6">
          {list.status === "loading" ? (
            <div className="h-[440px] animate-pulse rounded-2xl bg-card-muted" />
          ) : !symbol ? (
            <div className="rounded-2xl border border-dashed border-border p-10 text-center">
              <p className="font-medium">No instruments loaded</p>
              <p className="mt-1 text-sm text-muted">Add instruments to the database to chart them.</p>
            </div>
          ) : (
            <>
              <div className="mb-4 flex flex-wrap items-end justify-between gap-4">
                <div>
                  <div className="num text-2xl font-semibold">{symbol}</div>
                  <div className="text-sm text-muted">{selected?.name ?? ""}</div>
                </div>
                <div className="flex items-center gap-3">
                  <span className="num text-3xl font-semibold">{last ? fmt(last.close) : "—"}</span>
                  <Delta value={change} />
                </div>
              </div>

              <div className="mb-3 flex flex-wrap items-center gap-3">
                <Pills value={range} options={[...RANGES]} onChange={setRange} />
                <Pills value={interval} options={[...INTERVALS]} onChange={setInterval} />
                <Pills<"candles" | "line">
                  value={chartType}
                  options={[
                    { value: "candles", label: "Candles" },
                    { value: "line", label: "Line" },
                  ]}
                  onChange={setChartType}
                />
              </div>
              <div className="mb-4 flex flex-wrap gap-1.5">
                <Chip active={sma20} onClick={() => setSma20((v) => !v)}>SMA 20</Chip>
                <Chip active={sma50} onClick={() => setSma50((v) => !v)}>SMA 50</Chip>
                <Chip active={ema20} onClick={() => setEma20((v) => !v)}>EMA 20</Chip>
                <Chip active={bb} onClick={() => setBb((v) => !v)}>Bollinger</Chip>
                <Chip active={rsiOn} onClick={() => setRsiOn((v) => !v)}>RSI 14</Chip>
              </div>

              {history.status === "loading" && <div className="h-[440px] animate-pulse rounded-2xl bg-card-muted" />}
              {history.status === "error" && (
                <div className="rounded-2xl bg-negative/10 p-6 text-sm text-negative">
                  <p className="font-medium">Could not load price history</p>
                  <p className="mt-1">{history.message}</p>
                  <button onClick={() => setReloadKey((k) => k + 1)} className="mt-3 underline">
                    Retry
                  </button>
                </div>
              )}
              {history.status === "ok" && bars.length === 0 && (
                <div className="rounded-2xl border border-dashed border-border p-10 text-center">
                  <p className="font-medium">No bars returned</p>
                  <p className="mt-1 text-sm text-muted">The data source had nothing for this range.</p>
                </div>
              )}
              {history.status === "ok" && bars.length > 0 && (
                <>
                  <PriceChart
                    bars={bars}
                    chartType={chartType}
                    showSma20={sma20}
                    showSma50={sma50}
                    showEma20={ema20}
                    showBb={bb}
                    showRsi={rsiOn}
                  />
                  <p className="num mt-3 text-xs text-muted">
                    Source: {history.data.meta.source}
                    {history.data.meta.fetched_at ? ` · fetched ${history.data.meta.fetched_at}` : ""} ·{" "}
                    {bars.length} bars · indicators computed in the browser for display
                  </p>
                </>
              )}
            </>
          )}
        </Card>
      </div>
    </div>
  );
}

export default function MarketsPage() {
  return (
    <Suspense fallback={<div className="h-96 animate-pulse rounded-3xl bg-card-muted" />}>
      <MarketsContent />
    </Suspense>
  );
}
