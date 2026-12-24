"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, Check, ChevronDown, Linkedin } from "lucide-react";
import { Card } from "@/components/ui/card";

type Counts = {
  instruments: number | null;
  strategies: number | null;
  backtests: number | null;
  experiments: number | null;
};

const isNum = (n: unknown): n is number => typeof n === "number" && Number.isFinite(n);

async function countOf(path: string): Promise<number | null> {
  try {
    const r = await fetch(path, { headers: { Accept: "application/json" } });
    if (!r.ok) return null;
    const j: unknown = await r.json();
    if (Array.isArray(j)) return j.length;
    const o = j as { total?: unknown; items?: unknown };
    if (isNum(o.total)) return o.total;
    if (Array.isArray(o.items)) return o.items.length;
    return null;
  } catch {
    return null;
  }
}

type Step = {
  title: string;
  body: string;
  href: string;
  cta: string;
  also?: { href: string; cta: string };
  done?: (c: Counts) => boolean | null;
};

const STEPS: Step[] = [
  {
    title: "Look at the market",
    body: "Pick an instrument and read its chart. Switch timeframes and turn on SMA, EMA, Bollinger Bands or RSI to see how it has behaved. Need a ticker that is not listed? Type it into the Add box. It is checked against real price data before it is saved.",
    href: "/markets",
    cta: "Open Markets",
    done: (c) => (c.instruments === null ? null : c.instruments > 0),
  },
  {
    title: "Compare instruments",
    body: "Select 2 to 6 instruments and see them on identical dates: growth of 100, volatility, drawdown and how closely they move together. Use it so you do not build two strategies on what is really the same bet.",
    href: "/research-lab",
    cta: "Open Research Lab",
  },
  {
    title: "Pick a strategy",
    body: "Read each strategy's exact rule and default settings. Seven are available: Buy and Hold (the baseline), MA Crossover, Momentum, Mean Reversion, RSI, Bollinger Bands and Breakout.",
    href: "/strategy-builder",
    cta: "Open Strategy Builder",
  },
  {
    title: "Run a backtest",
    body: "Choose instrument, strategy, dates, capital and costs, then run it. Keep the default commission and slippage at first. A strategy that only works with zero costs does not work.",
    href: "/backtesting",
    cta: "Open Backtesting",
    done: (c) => (c.backtests === null ? null : c.backtests > 0),
  },
  {
    title: "Check the risk",
    body: "Select a saved backtest to see its drawdown, rolling volatility, VaR, CVaR and return distribution. Ask yourself whether you could have sat through the worst stretch without quitting.",
    href: "/risk-analytics",
    cta: "Open Risk Analytics",
  },
  {
    title: "See the market state",
    body: "Find out whether the instrument was trending, ranging or turbulent, and how long each state usually lasts. Then compare that with when your strategy made or lost money.",
    href: "/regime-explorer",
    cta: "Open Regime Explorer",
  },
  {
    title: "Stress-test it",
    body: "Run every strategy on one instrument, or sweep one parameter, and rank the results. Then put two saved backtests side by side. Expect a winner picked from many variants to look worse on data it has not seen.",
    href: "/experiments",
    cta: "Open Experiments",
    also: { href: "/compare", cta: "Open Compare" },
    done: (c) => (c.experiments === null ? null : c.experiments > 0),
  },
];

const FEATURES: [string, string, string][] = [
  ["Markets", "/markets", "Charts, indicators and real daily, weekly and monthly prices. Add any ticker Yahoo Finance knows."],
  ["Research Lab", "/research-lab", "Compare up to six instruments on the same dates: growth, risk statistics and correlations."],
  ["Strategy Builder", "/strategy-builder", "Seven strategies with their exact rules and default settings."],
  ["Backtesting", "/backtesting", "Replay a strategy over history with costs, then read the equity curve and every trade."],
  ["Risk Analytics", "/risk-analytics", "Drawdown, volatility, VaR and CVaR measured on a saved backtest."],
  ["Regime Explorer", "/regime-explorer", "Trend, volatility and K-Means detectors vote on the market state at every bar."],
  ["Experiments", "/experiments", "Rank every strategy, or sweep one setting, on the same instrument and window."],
  ["Compare", "/compare", "Two saved backtests side by side, normalised to 100 at their own start."],
];

const GLOSSARY: { group: string; items: [string, string][] }[] = [
  {
    group: "Return",
    items: [
      ["Total return", "How much the account grew or shrank over the window, after costs."],
      ["Buy & hold", "What you would have made by simply owning the instrument over the same window. This is the bar a strategy has to beat."],
      ["vs buy & hold", "Strategy return minus buy-and-hold return, in percentage points. Negative means owning it was better."],
      ["CAGR", "Total return converted to a yearly compounding rate, so windows of different lengths can be compared."],
    ],
  },
  {
    group: "Return for the risk taken",
    items: [
      ["Sharpe", "Average return above the risk-free rate, per unit of volatility, annualised. Higher is better. Around 1 is decent, but it means little from a handful of trades."],
      ["Sortino", "Like Sharpe, but only penalises falls. Useful when the big moves are mostly up."],
      ["Calmar", "CAGR divided by the maximum drawdown. How much yearly return you earned per unit of worst-case pain."],
    ],
  },
  {
    group: "Risk",
    items: [
      ["Volatility (ann.)", "How much returns swing around, scaled to a year. Higher means a bumpier ride."],
      ["Max drawdown", "The worst peak-to-trough fall of the account. The honest question is whether you would have held on through it."],
      ["VaR 95% (1 bar)", "The loss that was exceeded on only the worst 5% of bars. A tail measure, not a limit."],
      ["CVaR 95%", "The average loss on those worst 5% of bars. It tells you how bad the bad days were."],
    ],
  },
  {
    group: "Trades",
    items: [
      ["Win rate", "Share of closed trades that made money. A low win rate can still be fine if the winners are large."],
      ["Profit factor", "Total profit from winners divided by total loss from losers. Above 1 means the strategy made money overall."],
      ["Time in market", "Share of bars the strategy held a position. Low exposure explains why returns and risk are both lower."],
      ["Trades", "Number of closed round trips. With very few, every other number is weak evidence."],
    ],
  },
  {
    group: "Regimes",
    items: [
      ["Bull / Bear / Sideways", "Rising, falling or range-bound, from the recent 60-bar return against the 100-bar average."],
      ["High volatility", "Recent volatility is in the top 20% of everything seen so far."],
      ["Mixed signals", "The detectors disagree. It is shown rather than guessed."],
      ["Confidence", "Votes for the winning regime divided by votes cast. 67% means two of three agreed."],
      ["Transitions", "The chance the next bar is the column regime, given today is the row regime. The diagonal is how sticky a state is."],
    ],
  },
  {
    group: "Research Lab",
    items: [
      ["Correlation", "From −1 to +1: how closely two instruments' returns move together. +1 is lockstep, 0 is unrelated, negative moves the opposite way."],
      ["Rolling correlation", "The same measure over a moving window. It usually rises when markets sell off, exactly when you want diversification."],
      ["Skew", "Negative means a longer tail of big losses than big gains."],
      ["Excess kurtosis", "Above 0 means fatter tails than a normal distribution: extreme days happen more often than a bell curve says."],
      ["Lag-1 autocorrelation", "Does a rise tend to follow a rise (positive) or a fall (negative)? Near 0 means yesterday tells you little."],
    ],
  },
];

const HONEST: string[] = [
  "A signal on one bar is traded at the next bar's open, never at the price that created it.",
  "Commission and slippage are charged on every entry and exit.",
  "Signals and regime labels use only data available at that moment. Tests cut off the future and check nothing earlier changes.",
  "Every result is shown beside buy and hold on the same window.",
  "A number that cannot be calculated shows a dash. It is never filled with zero or a guess.",
  "A run that fails is saved as failed with its error. Nothing is faked to look like a result.",
];

const LIMITS: string[] = [
  "Long or flat only. Strategies buy or sit in cash. They never short.",
  "Research only. Nothing here places an order or connects to a broker.",
  "Prices come from free Yahoo Finance data, adjusted for splits and dividends. Gaps and later revisions are possible. The source is shown on each result.",
  "A backtest describes the past. A rule that fit history can fail on new data, so test it on a different period before believing it.",
  "More variants means more luck. Pick the best of twenty and you have partly picked the best noise.",
  "Costs are estimates. Real fills, taxes, borrowing and thin liquidity can be worse.",
  "Few trades means weak evidence. Sharpe or win rate from a handful of trades says little.",
];

const FAQ: [string, string][] = [
  [
    "Why does my strategy lose to buy and hold?",
    "That is normal. Most simple rules underperform simply owning a strong stock in a rising market. What a rule can offer is a smaller drawdown, so compare risk as well as return.",
  ],
  [
    "Why do some numbers show a dash?",
    "A dash means the number is undefined: for example Sharpe when returns never change, or profit factor when there was no losing trade. It is never replaced with zero.",
  ],
  [
    "Where does the price data come from?",
    "Yahoo Finance through the free yfinance library, cached on your machine. The source and fetch time appear on every result.",
  ],
  [
    "Why does my backtest start later than the date I chose?",
    "Indicators need warm-up history, and the data may begin later than your start date. The result lists the real first and last bar and warns when they differ.",
  ],
  [
    "Can I trade with this?",
    "No. It is a simulation and research tool. No orders are placed, and nothing here is financial advice.",
  ],
];

function Eyebrow({ children }: { children: React.ReactNode }) {
  return <p className="mb-3 text-xs font-semibold uppercase tracking-[0.2em] text-muted">{children}</p>;
}

const primaryBtn =
  "inline-flex items-center gap-2 rounded-full bg-ink px-5 py-2.5 text-sm font-semibold text-ink-foreground transition hover:opacity-90";
const ghostBtn =
  "glass inline-flex items-center gap-2 rounded-full px-5 py-2.5 text-sm font-semibold transition hover:opacity-90";

export default function HomePage() {
  const router = useRouter();
  const [counts, setCounts] = useState<Counts>({ instruments: null, strategies: null, backtests: null, experiments: null });
  const [demoLoading, setDemoLoading] = useState(false);
  const [demoError, setDemoError] = useState<string | null>(null);
  const [completedSteps, setCompletedSteps] = useState<string[]>([]);
  useEffect(() => {
    try {
      const saved = JSON.parse(window.localStorage.getItem("veyra:onboarding-completed:v1") ?? "[]");
      if (Array.isArray(saved)) setCompletedSteps(saved.filter((value): value is string => typeof value === "string"));
    } catch {
      setCompletedSteps([]);
    }
  }, []);



  async function startDemoWorkflow() {
    setDemoLoading(true);
    setDemoError(null);
    try {
      const existing = await fetch("/v1/markets/?search=SPY&limit=100", { headers: { Accept: "application/json" } });
      if (!existing.ok) throw new Error("Could not check the instrument catalogue.");
      const listed = await existing.json() as { items?: { id: number; symbol: string }[] };
      let spy = (listed.items ?? []).find((item) => item.symbol === "SPY");
      if (!spy) {
        const added = await fetch("/v1/markets/", {
          method: "POST",
          headers: { Accept: "application/json", "Content-Type": "application/json" },
          body: JSON.stringify({ symbol: "SPY" }),
        });
        if (!added.ok && added.status !== 409) {
          const body = await added.json().catch(() => null) as { detail?: unknown } | null;
          throw new Error(typeof body?.detail === "string" ? body.detail : "Could not prepare the sample instrument.");
        }
        if (added.ok) spy = await added.json() as { id: number; symbol: string };
        else {
          const refreshed = await fetch("/v1/markets/?search=SPY&limit=100", { headers: { Accept: "application/json" } });
          const data = await refreshed.json() as { items?: { id: number; symbol: string }[] };
          spy = (data.items ?? []).find((item) => item.symbol === "SPY");
        }
      }
      if (!spy) throw new Error("SPY could not be found after setup. Try adding it from Markets.");
      router.push("/backtesting?symbol=SPY&strategy=ma_crossover&demo=1");
    } catch (e) {
      setDemoError((e as Error).message || "Could not start the sample workflow.");
    } finally {
      setDemoLoading(false);
    }
  }

  useEffect(() => {
    let cancelled = false;
    Promise.all([
      countOf("/v1/markets/"),
      countOf("/v1/strategies/"),
      countOf("/v1/backtesting/?status=completed&limit=1"),
      countOf("/v1/backtesting/experiments"),
    ]).then(([instruments, strategies, backtests, experiments]) => {
      if (!cancelled) setCounts({ instruments, strategies, backtests, experiments });
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const show = (n: number | null) => (n === null ? "—" : String(n));

  return (
    <div className="mx-auto max-w-6xl space-y-24 pb-12">
      <section className="space-y-5">
        <Card variant="white" className="p-8 md:p-14">
          <p className="mb-5 text-xs font-semibold uppercase tracking-[0.2em] text-muted">Veyra Quant · quantitative research</p>
          <h1 className="max-w-4xl text-5xl font-semibold leading-[1.05] tracking-tight md:text-7xl">
            Test the idea before it tests your account.
          </h1>
          <p className="mt-6 max-w-2xl text-lg leading-relaxed text-muted">
            Veyra Quant is a research workspace for rule-based trading. Choose an instrument and a strategy, replay it over real historical prices, and see both what it would have earned and how much it would have hurt along the way.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <button type="button" onClick={startDemoWorkflow} disabled={demoLoading} className={primaryBtn + " disabled:opacity-60"}>
              {demoLoading ? "Preparing sample…" : "Try a sample backtest"} <ArrowRight className="size-4" />
            </button>
            <Link href="/backtesting" className={ghostBtn}>Open Backtesting</Link>
            <a href="#guide" className={ghostBtn}>Read the guide</a>
          </div>
          <ul className="mt-8 flex flex-wrap gap-x-6 gap-y-2 text-xs text-muted">
            {["Real Yahoo Finance prices", "Fills on the next bar's open", "Costs on every trade", "Research only, no live trading"].map((t) => (
              <li key={t} className="flex items-center gap-1.5"><Check className="size-3.5" />{t}</li>
            ))}
          </ul>
        </Card>

        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          {([
            ["Research tools", "8", "One connected workflow"],
            ["Built-in strategies", "7", "Transparent rules and parameters"],
            ["Bar intervals", "3", "Daily, weekly and monthly"],
            ["Live execution", "Off", "Simulation and research only"],
          ] as const).map(([label, value, detail]) => (
            <Card key={label} variant="muted" className="p-5">
              <div className="text-xs text-muted">{label}</div>
              <div className="mt-1 text-2xl font-semibold">{value}</div>
              <div className="mt-1 text-xs text-muted">{detail}</div>
            </Card>
          ))}
        </div>
        <p className="text-center text-xs text-muted">Platform capabilities, not user activity or fabricated performance results.</p>
      </section>

      <section>
        <Eyebrow>The problem</Eyebrow>
        <h2 className="max-w-3xl text-3xl font-semibold tracking-tight md:text-5xl">Most trading ideas never get tested honestly.</h2>
        <div className="mt-8 grid gap-4 md:grid-cols-3">
          {[
            ["Charts flatter you", "You remember the setups that worked. You never see the ones that would have lost money, so every idea looks better than it is."],
            ["Backtests cheat without telling you", "A common bug lets a strategy trade at a price it could not have known, or ignores fees. The result looks great and is worthless."],
            ["One number hides the pain", "A strategy that returned +25% can still have fallen 29% on the way. Return without risk is half the story."],
          ].map(([t, b]) => (
            <Card key={t} variant="white">
              <h3 className="text-lg font-semibold">{t}</h3>
              <p className="mt-2 text-sm leading-relaxed text-muted">{b}</p>
            </Card>
          ))}
        </div>
        <Card variant="muted" className="mt-4">
          <h3 className="font-semibold">What Veyra does about it</h3>
          <ul className="mt-3 grid gap-2 md:grid-cols-2">
            {HONEST.map((h) => (
              <li key={h} className="flex gap-2 text-sm text-muted">
                <Check className="mt-0.5 size-4 shrink-0 text-positive" />
                {h}
              </li>
            ))}
          </ul>
        </Card>
      </section>

      <section>
        <Eyebrow>What is inside</Eyebrow>
        <h2 className="max-w-3xl text-3xl font-semibold tracking-tight md:text-5xl">Eight tools, one workflow.</h2>
        <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {FEATURES.map(([name, href, text]) => (
            <Link key={name} href={href} className="group">
              <Card variant="white" className="h-full transition group-hover:-translate-y-0.5">
                <h3 className="flex items-center justify-between font-semibold">
                  {name}
                  <ArrowRight className="size-4 opacity-40 transition group-hover:translate-x-0.5 group-hover:opacity-100" />
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-muted">{text}</p>
              </Card>
            </Link>
          ))}
        </div>
      </section>

      <section id="guide" className="scroll-mt-28">
        <Eyebrow>Step by step</Eyebrow>
        <h2 className="max-w-3xl text-3xl font-semibold tracking-tight md:text-5xl">From a hunch to a tested result.</h2>
        <p className="mt-3 max-w-2xl text-sm text-muted">Follow the steps in order the first time. A tick means your workspace already has that step done.</p>
        <ol className="mt-8 space-y-4">
          {STEPS.map((s, i) => {
            const stepId = String(i + 1);
            const isDone = completedSteps.includes(stepId);
            return (
              <li key={s.title}>
                <Card variant="white" className="flex flex-col gap-4 md:flex-row md:items-start">
                  <span className="num flex size-12 shrink-0 items-center justify-center rounded-full bg-ink text-lg font-semibold text-ink-foreground">
                    {i + 1}
                  </span>
                  <div className="flex-1">
                    <div className="flex flex-wrap items-center gap-3">
                      <h3 className="text-xl font-semibold">{s.title}</h3>
                      {isDone && (
                        <span className="flex items-center gap-1 rounded-full bg-positive/15 px-2.5 py-0.5 text-xs font-medium text-positive">
                          <Check className="size-3" /> Done
                        </span>
                      )}
                      {!isDone && (
                        <span className="rounded-full bg-foreground/10 px-2.5 py-0.5 text-xs text-muted">Not yet</span>
                      )}
                    </div>
                    <p className="mt-2 text-sm leading-relaxed text-muted">{s.body}</p>
                    <div className="mt-4 flex flex-wrap gap-2">
                      <Link href={s.href} className={primaryBtn}>
                        {s.cta} <ArrowRight className="size-4" />
                      </Link>
                      {s.also && (
                        <Link href={s.also.href} className={ghostBtn}>
                          {s.also.cta}
                        </Link>
                      )}
                    </div>
                  </div>
                </Card>
              </li>
            );
          })}
        </ol>
      </section>

      <section>
        <Eyebrow>Reading the results</Eyebrow>
        <h2 className="max-w-3xl text-3xl font-semibold tracking-tight md:text-5xl">What every number means.</h2>
        <div className="mt-8 grid gap-4 lg:grid-cols-2">
          {GLOSSARY.map((g) => (
            <Card key={g.group} variant="white">
              <h3 className="mb-3 text-lg font-semibold">{g.group}</h3>
              <dl className="space-y-3">
                {g.items.map(([term, text]) => (
                  <div key={term}>
                    <dt className="text-sm font-medium">{term}</dt>
                    <dd className="text-sm leading-relaxed text-muted">{text}</dd>
                  </div>
                ))}
              </dl>
            </Card>
          ))}
        </div>
      </section>

      <section>
        <Eyebrow>Before you trust a result</Eyebrow>
        <h2 className="max-w-3xl text-3xl font-semibold tracking-tight md:text-5xl">What this cannot tell you.</h2>
        <Card variant="white" className="mt-8">
          <ul className="space-y-3">
            {LIMITS.map((l) => (
              <li key={l} className="flex gap-3 text-sm leading-relaxed text-muted">
                <span className="mt-2 size-1.5 shrink-0 rounded-full bg-foreground/40" />
                {l}
              </li>
            ))}
          </ul>
        </Card>
      </section>

      <section>
        <Eyebrow>Questions</Eyebrow>
        <h2 className="max-w-3xl text-3xl font-semibold tracking-tight md:text-5xl">Quick answers.</h2>
        <div className="mt-8 space-y-3">
          {FAQ.map(([q, a]) => (
            <details key={q} className="glass group rounded-2xl px-5 py-4">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-4 font-medium [&::-webkit-details-marker]:hidden">
                {q}
                <ChevronDown className="size-4 shrink-0 transition group-open:rotate-180" />
              </summary>
              <p className="mt-3 text-sm leading-relaxed text-muted">{a}</p>
            </details>
          ))}
        </div>
      </section>

      <section id="about" className="scroll-mt-28">
        <Eyebrow>About the builder</Eyebrow>
        <Card variant="white" className="overflow-hidden p-7 md:p-10">
          <div className="grid gap-8 md:grid-cols-[1fr_auto] md:items-center">
            <div className="max-w-3xl">
              <p className="text-xs font-semibold uppercase tracking-[0.18em] text-muted">The person behind Veyra</p>
              <h2 className="mt-3 text-3xl font-semibold tracking-tight md:text-4xl">Hey, I’m Statcher Jean.</h2>
              <p className="mt-4 text-sm leading-relaxed text-muted md:text-base">
                I’m a 15-year-old student builder and a TKS Innovate 2026–27 participant. I’m interested in quantitative finance, financial markets, and software—and especially in what happens when you bring them together.
              </p>
              <p className="mt-3 text-sm leading-relaxed text-muted md:text-base">
                I started building Veyra Quant to make strategy research more transparent and approachable: a place to test an idea against historical data, understand the risks behind the returns, and question the results instead of blindly trusting a backtest.
              </p>
              <p className="mt-3 text-sm leading-relaxed text-muted md:text-base">
                I’m still learning, building, and figuring things out as I go. Veyra is part of that process—and I’m excited to keep improving it in public.
              </p>
              <p className="mt-5 text-xs font-medium text-muted">Statcher Jean <span className="mx-1.5 opacity-40">·</span> she/her <span className="mx-1.5 opacity-40">·</span> Student builder</p>
            </div>
            <a
              href="https://www.linkedin.com/in/statcher-e-jean-6781bb440/"
              target="_blank"
              rel="noreferrer"
              className="inline-flex w-fit items-center gap-2 rounded-full bg-ink px-5 py-3 text-sm font-semibold text-ink-foreground transition hover:opacity-90"
            >
              <Linkedin className="size-4" /> Connect on LinkedIn <ArrowRight className="size-4" />
            </a>
          </div>
        </Card>
      </section>

      <section>
        <Card variant="dark" className="p-8 text-center md:p-14">
          <h2 className="text-3xl font-semibold tracking-tight md:text-5xl">Start with one honest backtest.</h2>
          <p className="mx-auto mt-3 max-w-xl text-sm opacity-70">
            Run Buy and Hold first. Every other strategy has to beat it, and now you know what to measure it with.
          </p>
          <div className="mt-6 flex flex-wrap justify-center gap-3">
            <Link
              href="/backtesting"
              className="inline-flex items-center gap-2 rounded-full bg-ink-foreground px-5 py-2.5 text-sm font-semibold text-ink transition hover:opacity-90"
            >
              Run a backtest <ArrowRight className="size-4" />
            </Link>
            <Link href="/markets" className="inline-flex items-center gap-2 rounded-full border border-current/30 px-5 py-2.5 text-sm font-semibold transition hover:opacity-80">
              Browse markets
            </Link>
          </div>
          {demoError && <p role="alert" className="mt-4 text-sm text-negative">{demoError}</p>}
          <p className="mt-8 text-xs opacity-60">The sample uses live historical market data and creates no backtest until you press Run. Veyra is a research and simulation tool, not investment advice.</p>
        </Card>
      </section>
    </div>
  );
}
