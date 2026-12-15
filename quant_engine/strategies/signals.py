"""Vectorised, look-ahead-safe strategy signals (long/flat only).

Each function takes OHLC bars and returns a 0/1 array: the position the strategy
wants to hold AFTER seeing bar t's close. The engine executes it at bar t+1's open.
A signal at bar t may only use data from bars <= t (enforced by prefix-invariance tests).
"""
from __future__ import annotations

import inspect

import numpy as np
import pandas as pd


def _state(enter: np.ndarray, exit_: np.ndarray) -> np.ndarray:
    """Stateful long/flat position from entry and exit conditions."""
    pos = np.zeros(len(enter), dtype=np.int8)
    held = 0
    for i in range(len(enter)):
        if held == 0 and enter[i]:
            held = 1
        elif held == 1 and exit_[i]:
            held = 0
        pos[i] = held
    return pos


def _rsi_wilder(close: pd.Series, period: int) -> pd.Series:
    """RSI with Wilder smoothing (alpha = 1/period, seeded with the first observation)."""
    delta = close.diff()
    gain = delta.clip(lower=0.0)
    loss = -delta.clip(upper=0.0)
    avg_gain = gain.ewm(alpha=1.0 / period, adjust=False, min_periods=period).mean()
    avg_loss = loss.ewm(alpha=1.0 / period, adjust=False, min_periods=period).mean()
    rs = avg_gain / avg_loss
    out = 100.0 - 100.0 / (1.0 + rs)
    out[(avg_loss == 0) & avg_gain.notna()] = 100.0
    return out


def ma_crossover(df: pd.DataFrame, short_window: int = 10, long_window: int = 30) -> np.ndarray:
    """Long while the short SMA is above the long SMA."""
    if short_window < 1 or short_window >= long_window:
        raise ValueError("short_window must be >= 1 and less than long_window")
    c = df["close"]
    short = c.rolling(short_window).mean()
    long_ = c.rolling(long_window).mean()
    return (short > long_).to_numpy(dtype=np.int8)


def momentum(df: pd.DataFrame, lookback: int = 20, threshold: float = 0.0) -> np.ndarray:
    """Long while the return over `lookback` bars exceeds `threshold`."""
    if lookback < 1:
        raise ValueError("lookback must be >= 1")
    c = df["close"]
    ret = c / c.shift(lookback) - 1.0
    return (ret > threshold).to_numpy(dtype=np.int8)


def mean_reversion(
    df: pd.DataFrame, window: int = 20, entry_z: float = 1.0, exit_z: float = 0.0
) -> np.ndarray:
    """Enter when the z-score of close falls below -entry_z; exit when it recovers to exit_z."""
    if window < 2 or entry_z <= 0:
        raise ValueError("window must be >= 2 and entry_z > 0")
    c = df["close"]
    z = (c - c.rolling(window).mean()) / c.rolling(window).std()
    return _state((z < -entry_z).to_numpy(), (z >= exit_z).to_numpy())


def rsi(df: pd.DataFrame, period: int = 14, oversold: float = 30.0, overbought: float = 70.0) -> np.ndarray:
    """Enter when RSI < oversold; exit when RSI > overbought."""
    if period < 2 or not (0 < oversold < overbought < 100):
        raise ValueError("need period >= 2 and 0 < oversold < overbought < 100")
    r = _rsi_wilder(df["close"], period)
    return _state((r < oversold).to_numpy(), (r > overbought).to_numpy())


def bollinger(df: pd.DataFrame, window: int = 20, num_std: float = 2.0) -> np.ndarray:
    """Enter when close drops below the lower band; exit when it returns to the middle band."""
    if window < 2 or num_std <= 0:
        raise ValueError("window must be >= 2 and num_std > 0")
    c = df["close"]
    mid = c.rolling(window).mean()
    lower = mid - num_std * c.rolling(window).std()
    return _state((c < lower).to_numpy(), (c >= mid).to_numpy())


def breakout(df: pd.DataFrame, entry_window: int = 20, exit_window: int = 10) -> np.ndarray:
    """Enter on a close above the prior `entry_window`-bar high; exit on a close below the prior `exit_window`-bar low."""
    if entry_window < 1 or exit_window < 1:
        raise ValueError("windows must be >= 1")
    highest = df["high"].rolling(entry_window).max().shift(1)
    lowest = df["low"].rolling(exit_window).min().shift(1)
    c = df["close"]
    return _state((c > highest).to_numpy(), (c < lowest).to_numpy())


def buy_hold(df: pd.DataFrame) -> np.ndarray:
    """Always long (enters at the second bar's open, since a signal needs one bar to act on)."""
    return np.ones(len(df), dtype=np.int8)


SIGNAL_FUNCS = {
    "ma_crossover": ma_crossover,
    "momentum": momentum,
    "mean_reversion": mean_reversion,
    "rsi": rsi,
    "bollinger": bollinger,
    "breakout": breakout,
    "buy_hold": buy_hold,
}

REQUIRED_COLUMNS = ("open", "high", "low", "close")


def default_params(name: str) -> dict:
    func = _get(name)
    return {
        p.name: p.default
        for p in inspect.signature(func).parameters.values()
        if p.name != "df" and p.default is not inspect.Parameter.empty
    }


def _get(name: str):
    if name not in SIGNAL_FUNCS:
        raise ValueError(f"Unknown strategy '{name}'. Available: {', '.join(SIGNAL_FUNCS)}")
    return SIGNAL_FUNCS[name]


def compute_signals(name: str, df: pd.DataFrame, params: dict | None = None) -> np.ndarray:
    func = _get(name)
    params = dict(params or {})
    allowed = set(inspect.signature(func).parameters) - {"df"}
    unknown = set(params) - allowed
    if unknown:
        raise ValueError(f"Unknown parameters for {name}: {sorted(unknown)}. Allowed: {sorted(allowed)}")
    missing = [c for c in REQUIRED_COLUMNS if c not in df.columns]
    if missing:
        raise ValueError(f"Missing columns: {missing}")
    out = np.asarray(func(df, **params), dtype=np.int8)
    if out.shape != (len(df),) or not np.isin(out, (0, 1)).all():
        raise ValueError(f"Strategy {name} returned an invalid signal array")
    return out
