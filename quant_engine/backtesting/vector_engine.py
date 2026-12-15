"""Backtest engine: long/flat, next-bar-open execution, per-side costs, mark-to-market equity.

Timing rule (no look-ahead): a signal computed from bar t's close is acted on at bar t+1's open.
Equity is marked at each bar's close. Costs and slippage apply on every entry and exit.
"""
from __future__ import annotations

import math
from dataclasses import asdict, dataclass

import numpy as np
import pandas as pd

PERIODS_PER_YEAR = {"1d": 252, "1wk": 52, "1mo": 12}  # use 365 for 24/7 markets such as crypto


@dataclass(frozen=True)
class BacktestSettings:
    initial_capital: float = 100_000.0
    commission_pct: float = 0.0     # fraction of trade value, per side (0.001 = 0.1%)
    slippage_pct: float = 0.0       # fraction of price, per side (buys fill higher, sells lower)
    position_size: float = 1.0      # fraction of cash committed at each entry
    risk_free_rate: float = 0.0     # annual
    periods_per_year: int = 252

    def validate(self) -> None:
        if self.initial_capital <= 0:
            raise ValueError("initial_capital must be positive")
        if not (0 <= self.commission_pct < 1):
            raise ValueError("commission_pct must be in [0, 1)")
        if not (0 <= self.slippage_pct < 1):
            raise ValueError("slippage_pct must be in [0, 1)")
        if not (0 < self.position_size <= 1):
            raise ValueError("position_size must be in (0, 1]")
        if self.risk_free_rate < 0:
            raise ValueError("risk_free_rate cannot be negative")
        if self.periods_per_year <= 0:
            raise ValueError("periods_per_year must be positive")


def _f(x):
    """JSON-safe float: NaN/inf become None."""
    if x is None:
        return None
    x = float(x)
    return x if math.isfinite(x) else None


def _validate_frame(df: pd.DataFrame) -> pd.Series:
    for col in ("date", "open", "high", "low", "close"):
        if col not in df.columns:
            raise ValueError(f"Missing column '{col}'")
    if len(df) < 2:
        raise ValueError("Need at least 2 bars")
    prices = df[["open", "high", "low", "close"]].to_numpy(dtype=float)
    if not np.isfinite(prices).all() or (prices <= 0).any():
        raise ValueError("Prices must be finite and positive")
    dates = pd.to_datetime(df["date"])
    if not dates.is_monotonic_increasing or dates.duplicated().any():
        raise ValueError("Dates must be strictly increasing")
    return dates


def compute_metrics(equity, initial_capital: float, periods_per_year: int, risk_free_rate: float):
    """Return (metrics, drawdown_series). Ratios are None when undefined (never fabricated)."""
    equity = np.asarray(equity, dtype=float)
    n = len(equity)
    ppy = float(periods_per_year)

    prev = np.concatenate(([initial_capital], equity[:-1]))
    r = equity / prev - 1.0
    final = float(equity[-1])
    total_return = final / initial_capital - 1.0

    years = n / ppy
    cagr = (final / initial_capital) ** (1.0 / years) - 1.0 if final > 0 and years > 0 else None

    excess = r - risk_free_rate / ppy
    vol = float(np.std(r, ddof=1) * math.sqrt(ppy)) if n >= 2 else None
    sd_excess = float(np.std(excess, ddof=1)) if n >= 2 else 0.0
    sharpe = float(np.mean(excess) / sd_excess * math.sqrt(ppy)) if sd_excess > 1e-12 else None

    downside = float(math.sqrt(np.mean(np.minimum(excess, 0.0) ** 2)))
    sortino = float(np.mean(excess) / downside * math.sqrt(ppy)) if downside > 1e-12 else None

    curve = np.concatenate(([initial_capital], equity))
    peak = np.maximum.accumulate(curve)
    dd = curve / peak - 1.0
    max_dd = float(dd.min())
    calmar = cagr / abs(max_dd) if cagr is not None and max_dd < -1e-12 else None

    metrics = {
        "total_return": _f(total_return),
        "cagr": _f(cagr),
        "annualized_volatility": _f(vol),
        "sharpe_ratio": _f(sharpe),
        "sortino_ratio": _f(sortino),
        "max_drawdown": _f(max_dd),
        "calmar_ratio": _f(calmar),
        "final_equity": _f(final),
    }
    return metrics, dd[1:]


def run_backtest(df: pd.DataFrame, signals, settings: BacktestSettings | None = None, symbol: str = "") -> dict:
    s = settings or BacktestSettings()
    s.validate()
    dates = _validate_frame(df)
    target = np.asarray(signals).astype(int)
    if target.shape != (len(df),):
        raise ValueError("signals must have one value per bar")

    opens = df["open"].to_numpy(dtype=float)
    closes = df["close"].to_numpy(dtype=float)
    n = len(df)
    day = lambda i: pd.Timestamp(dates.iloc[i]).strftime("%Y-%m-%d")

    cash = float(s.initial_capital)
    shares = 0.0
    entry: dict | None = None
    equity = np.empty(n)
    held = np.zeros(n, dtype=bool)
    trades: list[dict] = []
    total_fees = 0.0
    total_slippage = 0.0

    for t in range(n):
        want = int(target[t - 1]) if t > 0 else 0  # decided at the previous close

        if want == 1 and shares == 0.0:
            px = opens[t] * (1.0 + s.slippage_pct)
            qty = (cash * s.position_size) / (px * (1.0 + s.commission_pct))
            if qty > 0:
                gross = qty * px
                fee = gross * s.commission_pct
                cash -= gross + fee
                shares = qty
                total_fees += fee
                total_slippage += qty * (px - opens[t])
                entry = {"bar": t, "price": px, "qty": qty, "fee": fee, "cost": gross + fee}

        elif want == 0 and shares > 0.0 and entry is not None:
            px = opens[t] * (1.0 - s.slippage_pct)
            gross = shares * px
            fee = gross * s.commission_pct
            cash += gross - fee
            total_fees += fee
            total_slippage += shares * (opens[t] - px)
            pnl = (gross - fee) - entry["cost"]
            trades.append({
                "id": f"T{len(trades) + 1}",
                "entry_date": day(entry["bar"]), "exit_date": day(t),
                "entry_bar": entry["bar"], "exit_bar": t,
                "entry_price": _f(entry["price"]), "exit_price": _f(px),
                "quantity": _f(entry["qty"]),
                "pnl": _f(pnl), "return_pct": _f(pnl / entry["cost"]),
                "fees": _f(entry["fee"] + fee), "bars_held": t - entry["bar"], "open": False,
            })
            shares = 0.0
            entry = None

        equity[t] = cash + shares * closes[t]
        held[t] = shares > 0.0

    if shares > 0.0 and entry is not None:  # still open at the end: marked, not closed
        unrealized = shares * closes[-1] - entry["cost"]
        trades.append({
            "id": f"T{len(trades) + 1}",
            "entry_date": day(entry["bar"]), "exit_date": None,
            "entry_bar": entry["bar"], "exit_bar": None,
            "entry_price": _f(entry["price"]), "exit_price": None,
            "quantity": _f(entry["qty"]),
            "pnl": _f(unrealized), "return_pct": _f(unrealized / entry["cost"]),
            "fees": _f(entry["fee"]), "bars_held": n - 1 - entry["bar"], "open": True,
        })

    metrics, dd = compute_metrics(equity, s.initial_capital, s.periods_per_year, s.risk_free_rate)

    closed = [t for t in trades if not t["open"]]
    wins = [t["pnl"] for t in closed if t["pnl"] > 0]
    losses = [t["pnl"] for t in closed if t["pnl"] < 0]
    gross_profit, gross_loss = sum(wins), -sum(losses)
    metrics.update({
        "exposure": _f(held.mean()),
        "total_trades": len(closed),
        "win_rate": _f(len(wins) / len(closed)) if closed else None,
        "profit_factor": _f(gross_profit / gross_loss) if gross_loss > 0 else None,
        "avg_win": _f(sum(wins) / len(wins)) if wins else None,
        "avg_loss": _f(sum(losses) / len(losses)) if losses else None,
        "total_fees": _f(total_fees),
        "total_slippage_cost": _f(total_slippage),
        "buy_and_hold_return": _f(closes[-1] / closes[0] - 1.0),
    })

    return {
        "symbol": symbol,
        "settings": asdict(s),
        "bars": n,
        "start": day(0),
        "end": day(n - 1),
        "metrics": metrics,
        "equity_curve": [
            {"t": day(i), "equity": _f(equity[i]), "drawdown": _f(dd[i])} for i in range(n)
        ],
        "trades": trades,
    }
