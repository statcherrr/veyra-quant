"""Causal regime ensemble: trend/momentum + volatility percentile + walk-forward K-Means.

Every label at bar t uses only bars <= t. K-Means centroids for a block of bars are fitted
on bars strictly before that block, so a label never sees its own future.
"""
from __future__ import annotations

import bisect
import math
from collections import Counter

import numpy as np
import pandas as pd

REGIMES = ("bull", "bear", "sideways", "volatile", "mixed")
PERIODS_PER_YEAR = {"1d": 252, "1wk": 52}

SMA_WINDOW = 100
MOM_WINDOW = 60
VOL_WINDOW = 20
RET_WINDOW = 20
TREND_Z = 0.5
VOL_PCT_HIGH = 0.80
VOL_MIN_HISTORY = 60
KM_K = 4
KM_MIN_TRAIN = 252
KM_MAX_TRAIN = 1260
KM_REFIT = 21
WARMUP = SMA_WINDOW - 1 + KM_MIN_TRAIN  # first labelled bar index
MIN_BARS = WARMUP + 60
MIN_STAT_OBS = 20


def _f(x):
    if x is None:
        return None
    x = float(x)
    return x if math.isfinite(x) else None


def _features(close: pd.Series) -> pd.DataFrame:
    logret = np.log(close).diff()
    sma = close.rolling(SMA_WINDOW).mean()
    logmom = np.log(close / close.shift(MOM_WINDOW))
    sd_mom = logret.rolling(MOM_WINDOW).std(ddof=1)
    f = pd.DataFrame(index=close.index)
    f["ret20"] = np.log(close / close.shift(RET_WINDOW))
    f["vol20"] = logret.rolling(VOL_WINDOW).std(ddof=1)
    f["dist"] = close / sma - 1.0
    f["z"] = (logmom / (sd_mom * math.sqrt(MOM_WINDOW))).replace([np.inf, -np.inf], np.nan)
    f["above_sma"] = close > sma
    f["sma_ok"] = sma.notna()
    return f


def _trend_votes(f: pd.DataFrame) -> np.ndarray:
    z = f["z"].to_numpy(float)
    above = f["above_sma"].to_numpy(bool)
    ready = np.isfinite(z) & f["sma_ok"].to_numpy(bool)
    out = np.full(len(f), None, dtype=object)
    out[ready] = "sideways"
    out[ready & (z > TREND_Z) & above] = "bull"
    out[ready & (z < -TREND_Z) & ~above] = "bear"
    return out


def _vol_rank(vol: np.ndarray) -> np.ndarray:
    """Share of vol values seen so far (including this one) that are <= this one."""
    out = np.full(len(vol), np.nan)
    seen: list[float] = []
    for i, v in enumerate(vol):
        if not np.isfinite(v):
            continue
        bisect.insort(seen, float(v))
        if len(seen) >= VOL_MIN_HISTORY:
            out[i] = bisect.bisect_right(seen, float(v)) / len(seen)
    return out


def _kmeans(X: np.ndarray, k: int, iters: int = 50) -> np.ndarray:
    """Plain Lloyd's algorithm with a deterministic start (points spread across the vol column)."""
    order = np.argsort(X[:, 1], kind="stable")
    pos = (np.linspace(0.1, 0.9, k) * (len(X) - 1)).astype(int)
    C = X[order[pos]].copy()
    for _ in range(iters):
        d = ((X[:, None, :] - C[None, :, :]) ** 2).sum(axis=2)
        lab = d.argmin(axis=1)
        new = C.copy()
        for j in range(k):
            m = lab == j
            if m.any():
                new[j] = X[m].mean(axis=0)
        if np.allclose(new, C):
            break
        C = new
    return C


def _name_clusters(C: np.ndarray) -> dict[int, str]:
    j_vol = int(np.argmax(C[:, 1]))
    rest = sorted((j for j in range(len(C)) if j != j_vol), key=lambda j: C[j, 0])
    names = {j_vol: "volatile", rest[0]: "bear", rest[-1]: "bull"}
    for j in rest[1:-1]:
        names[j] = "sideways"
    return names


def _kmeans_votes(f: pd.DataFrame) -> np.ndarray:
    X = f[["ret20", "vol20", "dist"]].to_numpy(float)
    n = len(X)
    ok = np.isfinite(X).all(axis=1)
    out = np.full(n, None, dtype=object)
    valid = np.flatnonzero(ok)
    if valid.size <= KM_MIN_TRAIN:
        return out
    start = int(valid[KM_MIN_TRAIN])
    while start < n:
        end = min(start + KM_REFIT, n)
        past = valid[valid < start][-KM_MAX_TRAIN:]
        train = X[past]
        mu = train.mean(axis=0)
        sd = train.std(axis=0)
        sd[sd < 1e-12] = 1.0
        centroids = _kmeans((train - mu) / sd, KM_K)
        names = _name_clusters(centroids)
        rows = np.arange(start, end)
        rows = rows[ok[rows]]
        if rows.size:
            z = (X[rows] - mu) / sd
            dist = ((z[:, None, :] - centroids[None, :, :]) ** 2).sum(axis=2)
            for r, j in zip(rows, dist.argmin(axis=1)):
                out[r] = names[int(j)]
        start = end
    return out


def detect_regimes(df: pd.DataFrame) -> pd.DataFrame:
    """Per-bar ensemble label. Columns: label, confidence, trend, kmeans, vol (None while warming up)."""
    if "close" not in df.columns:
        raise ValueError("Missing 'close' column")
    close = df["close"].astype(float).reset_index(drop=True)
    if len(close) < 2 or not np.isfinite(close).all() or (close <= 0).any():
        raise ValueError("Closes must be finite and positive")

    f = _features(close)
    trend = _trend_votes(f)
    km = _kmeans_votes(f)
    rank = _vol_rank(f["vol20"].to_numpy(float))

    n = len(close)
    label: list = [None] * n
    conf = [np.nan] * n
    vol_vote: list = [None] * n
    for i in range(n):
        if np.isfinite(rank[i]):
            vol_vote[i] = "volatile" if rank[i] >= VOL_PCT_HIGH else "calm"
        if trend[i] is None or km[i] is None or vol_vote[i] is None:
            continue
        cast = [trend[i], km[i]] + (["volatile"] if vol_vote[i] == "volatile" else [])
        counts = Counter(cast)
        top = max(counts.values())
        winners = [k for k, c in counts.items() if c == top]
        label[i] = winners[0] if len(winners) == 1 else "mixed"
        conf[i] = top / len(cast)

    return pd.DataFrame(
        {
            "label": pd.Series(label, dtype=object),
            "confidence": conf,
            "trend": pd.Series(list(trend), dtype=object),
            "kmeans": pd.Series(list(km), dtype=object),
            "vol": pd.Series(vol_vote, dtype=object),
        }
    )


def analyze(df: pd.DataFrame, interval: str) -> dict:
    if interval not in PERIODS_PER_YEAR:
        raise ValueError(f"Regime detection supports intervals: {', '.join(PERIODS_PER_YEAR)}")
    n = len(df)
    if n < MIN_BARS:
        raise ValueError(
            f"Not enough history: {n} bars. Regime detection needs at least {MIN_BARS} "
            f"({WARMUP} warm-up plus 60 labelled). Choose a longer range."
        )
    ppy = PERIODS_PER_YEAR[interval]
    out = detect_regimes(df)
    close = df["close"].to_numpy(float)
    dates = pd.to_datetime(df["date"]).dt.strftime("%Y-%m-%d").tolist()
    lab = out["label"].tolist()
    conf = out["confidence"].to_numpy(float)
    labelled = [i for i, x in enumerate(lab) if x is not None]
    m = len(labelled)

    rets = np.full(n, np.nan)
    rets[1:] = close[1:] / close[:-1] - 1.0

    runs: list[tuple[str, int]] = []  # (regime, length)
    i = 0
    while i < n:
        if lab[i] is None:
            i += 1
            continue
        j = i
        while j + 1 < n and lab[j + 1] == lab[i]:
            j += 1
        runs.append((lab[i], j - i + 1))
        i = j + 1

    present = [r for r in REGIMES if any(x == r for x in lab)]

    stats = []
    for r in present:
        idx = np.array([i for i in labelled if lab[i] == r])
        lens = [length for rg, length in runs if rg == r]
        nr = rets[idx[idx < n - 1] + 1]
        enough = nr.size >= MIN_STAT_OBS
        stats.append({
            "regime": r,
            "bars": int(idx.size),
            "share": idx.size / m,
            "episodes": len(lens),
            "avg_duration": float(np.mean(lens)),
            "next_bar_mean_ann": _f(nr.mean() * ppy) if enough else None,
            "next_bar_vol_ann": _f(nr.std(ddof=1) * math.sqrt(ppy)) if enough else None,
            "next_bar_obs": int(nr.size),
            "thin": not enough,
        })

    k = len(present)
    pos = {r: j for j, r in enumerate(present)}
    counts = np.zeros((k, k))
    for i in range(n - 1):
        a, b = lab[i], lab[i + 1]
        if a is not None and b is not None:
            counts[pos[a], pos[b]] += 1
    row_counts = counts.sum(axis=1)
    probs = [
        [_f(counts[a, b] / row_counts[a]) if row_counts[a] > 0 else None for b in range(k)]
        for a in range(k)
    ]

    last = labelled[-1]
    start_i = last
    while start_i > 0 and lab[start_i - 1] == lab[last]:
        start_i -= 1
    current = {
        "regime": lab[last],
        "confidence": _f(conf[last]),
        "since": dates[start_i],
        "bars_in_regime": last - start_i + 1,
        "votes": {
            "trend": out["trend"].iloc[last],
            "kmeans": out["kmeans"].iloc[last],
            "vol": out["vol"].iloc[last],
        },
    }

    mixed_share = sum(1 for i in labelled if lab[i] == "mixed") / m
    warnings = []
    if mixed_share > 0.4:
        warnings.append(
            f"The detectors disagree on {mixed_share:.0%} of bars ('Mixed signals'). Treat single-bar labels with caution."
        )
    if current["confidence"] is not None and current["confidence"] <= 0.5:
        warnings.append("The current regime has low confidence: the detectors are split.")
    thin = [s["regime"] for s in stats if s["thin"]]
    if thin:
        warnings.append(f"Too few observations for return statistics in: {', '.join(thin)}.")

    assumptions = [
        "Every label at bar t uses only bars up to t. K-Means centroids are fitted on bars before each 21-bar block and never see the block itself.",
        f"Trend/momentum: Bull when the {MOM_WINDOW}-bar return is more than {TREND_Z} standard deviations up and close is above the {SMA_WINDOW}-bar average; Bear is the mirror image; otherwise Sideways.",
        f"Volatility: High volatility when {VOL_WINDOW}-bar realised volatility ranks in the top 20% of all values seen so far. This detector only votes when volatility is high.",
        f"K-Means: {KM_K} clusters on {RET_WINDOW}-bar return, {VOL_WINDOW}-bar volatility and distance from the {SMA_WINDOW}-bar average (standardised), refitted every {KM_REFIT} bars on up to {KM_MAX_TRAIN} past bars. The highest-volatility cluster is High volatility; of the rest, the highest return is Bull, the lowest is Bear and the middle ones are Sideways.",
        "Ensemble: the most-voted regime wins; a tie is Mixed signals. Confidence is winning votes divided by votes cast.",
        f"The first {WARMUP} bars are warm-up and stay unlabelled.",
        "Return statistics use the next bar's return after each label, because the same bar's return helped create the label.",
        "Regimes describe the recent statistical state of the market. They are not forecasts.",
    ]

    return {
        "bars": n,
        "warmup_bars": WARMUP,
        "labelled_bars": m,
        "start": dates[0],
        "labelled_from": dates[labelled[0]],
        "end": dates[-1],
        "series": [
            {
                "t": dates[i],
                "close": _f(close[i]),
                "regime": lab[i],
                "confidence": _f(conf[i]) if lab[i] is not None else None,
            }
            for i in range(n)
        ],
        "current": current,
        "stats": stats,
        "transitions": {"regimes": present, "probs": probs, "row_counts": [int(c) for c in row_counts]},
        "mixed_share": _f(mixed_share),
        "warnings": warnings,
        "assumptions": assumptions,
    }
