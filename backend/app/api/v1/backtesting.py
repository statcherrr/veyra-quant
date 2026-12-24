"""Backtesting API: runs the vectorised engine on cached market data and persists the results.

Nothing here fabricates data: provider failures surface as 404/502, failed runs are stored as
'failed' with their error message, and no result is ever synthesised.
"""
import logging
import sys
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
from typing import Literal, Optional, Union

REPO_ROOT = Path(__file__).resolve().parents[4]  # .../veyra-quant (holds quant_engine/)
if str(REPO_ROOT) not in sys.path:
    sys.path.insert(0, str(REPO_ROOT))

import pandas as pd
from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.models.backtest import Backtest
from app.models.instrument import Instrument
from app.models.strategy import Strategy
from app.services.price_history import get_bars
from quant_engine.backtesting.vector_engine import (
    PERIODS_PER_YEAR,
    BacktestSettings,
    run_backtest,
)
from quant_engine.strategies.signals import SIGNAL_FUNCS, compute_signals, default_params


BUILTIN_STRATEGY_DESCRIPTIONS = {
    "ma_crossover": "Long when the short moving average is above the long moving average.",
    "momentum": "Long when trailing momentum exceeds the configured threshold.",
    "mean_reversion": "Long after a downside z-score extreme; exit on recovery.",
    "rsi": "Long when RSI is oversold; exit when RSI becomes overbought.",
    "bollinger": "Long below the lower Bollinger Band; exit at the middle band.",
    "breakout": "Long on a breakout above the prior high; exit below the prior low.",
    "buy_hold": "Always-long benchmark strategy.",
}


def ensure_builtin_strategies(db: Session) -> None:
    """Idempotently seed every implemented engine strategy into the active database."""
    existing = set(db.execute(select(Strategy.name)).scalars().all())
    added = False
    for name in SIGNAL_FUNCS:
        if name in existing:
            continue
        db.add(
            Strategy(
                name=name,
                description=BUILTIN_STRATEGY_DESCRIPTIONS[name],
                strategy_type=name,
                parameters=default_params(name),
            )
        )
        added = True
    if added:
        db.commit()

log = logging.getLogger(__name__)
router = APIRouter(prefix="/v1/backtesting", tags=["backtesting"])

MIN_BARS = 30
# Extra history fetched before the requested start so indicators are warmed up at the window start.
WARMUP_DAYS = {"1d": 400, "1wk": 1100, "1mo": 3000}
RANGE_LIMITS = (("1mo", 30), ("3mo", 90), ("6mo", 180), ("1y", 365), ("5y", 1825))
SUMMARY_KEYS = ("total_return", "cagr", "sharpe_ratio", "max_drawdown", "total_trades")


class BacktestRunRequest(BaseModel):
    strategy_id: int
    instrument_id: int
    interval: Literal["1d", "1wk", "1mo"] = "1d"
    start_date: date
    end_date: date
    params: dict[str, Union[int, float]] = Field(default_factory=dict)
    initial_capital: float = Field(100_000.0, gt=0)
    commission_pct: float = Field(0.0, ge=0, lt=0.1, description="Fraction per side, 0.001 = 0.1%")
    slippage_pct: float = Field(0.0, ge=0, lt=0.1, description="Fraction per side")
    position_size: float = Field(1.0, gt=0, le=1)
    risk_free_rate: float = Field(0.0, ge=0, lt=1, description="Annual, 0.04 = 4%")


def _range_for(start: date, interval: str) -> str:
    days = (date.today() - start).days + WARMUP_DAYS[interval]
    for key, limit in RANGE_LIMITS:
        if days <= limit:
            return key
    return "max"


def _coerce_params(name: str, params: dict) -> dict:
    """Integral values for integer-default parameters (e.g. window sizes sent as 10.0)."""
    defaults = default_params(name)
    out = {}
    for key, val in params.items():
        d = defaults.get(key)
        if isinstance(d, int) and not isinstance(d, bool) and float(val).is_integer():
            val = int(val)
        out[key] = val
    return out


def _frame(bars: list[dict]) -> pd.DataFrame:
    df = pd.DataFrame(bars).rename(columns={"t": "date"})
    df["date"] = pd.to_datetime(df["date"], utc=True).dt.tz_localize(None)
    df = df[["date", "open", "high", "low", "close"]].dropna()
    return df.sort_values("date").drop_duplicates("date").reset_index(drop=True)


def _serialize(bt: Backtest, strategy_name: Optional[str], symbol: Optional[str]) -> dict:
    stored = dict(bt.metrics or {})
    run = stored.pop("run", {})
    return {
        "id": bt.id,
        "name": bt.name,
        "status": bt.status,
        "created_at": bt.created_at.isoformat() if bt.created_at else None,
        "completed_at": bt.completed_at.isoformat() if bt.completed_at else None,
        "strategy": {"id": bt.strategy_id, "name": strategy_name},
        "instrument": {"id": bt.instrument_id, "symbol": symbol},
        "interval": bt.frequency,
        "start_date": bt.start_date,
        "end_date": bt.end_date,
        "metrics": stored,
        "run": run,
        "equity_curve": bt.equity_curve or [],
        "trades": bt.trades or [],
    }


@router.get("/", response_model=dict)
def list_backtests(
    instrument_id: Optional[int] = Query(None),
    strategy_id: Optional[int] = Query(None),
    status: Optional[str] = Query(None, description="running, completed or failed"),
    limit: int = Query(100, ge=1, le=500),
    offset: int = Query(0, ge=0),
    db: Session = Depends(get_db),
):
    """List saved backtests (newest first) with a small metrics summary."""
    query = select(Backtest)
    count = select(func.count()).select_from(Backtest)
    for col, val in (
        (Backtest.instrument_id, instrument_id),
        (Backtest.strategy_id, strategy_id),
        (Backtest.status, status),
    ):
        if val is not None:
            query = query.where(col == val)
            count = count.where(col == val)

    total = db.execute(count).scalar() or 0
    rows = db.execute(query.order_by(Backtest.id.desc()).offset(offset).limit(limit)).scalars().all()
    strategies = {s.id: s.name for s in db.execute(select(Strategy)).scalars()}
    symbols = {i.id: i.symbol for i in db.execute(select(Instrument)).scalars()}

    items = []
    for bt in rows:
        stored = bt.metrics or {}
        items.append({
            "id": bt.id,
            "name": bt.name,
            "status": bt.status,
            "strategy": {"id": bt.strategy_id, "name": strategies.get(bt.strategy_id)},
            "instrument": {"id": bt.instrument_id, "symbol": symbols.get(bt.instrument_id)},
            "interval": bt.frequency,
            "start_date": bt.start_date,
            "end_date": bt.end_date,
            "initial_capital": bt.initial_capital,
            "created_at": bt.created_at.isoformat() if bt.created_at else None,
            "summary": {k: stored.get(k) for k in SUMMARY_KEYS},
            "error": (stored.get("run") or {}).get("error"),
        })
    return {"items": items, "total": total, "page": offset // limit + 1, "page_size": limit}


@router.post("/run", response_model=dict)
def run_backtest_endpoint(req: BacktestRunRequest, db: Session = Depends(get_db)):
    """Run a backtest now and persist it. Signals at bar t fill at bar t+1's open."""
    if req.start_date >= req.end_date:
        raise HTTPException(status_code=422, detail="start_date must be before end_date")
    if req.end_date > date.today():
        raise HTTPException(status_code=422, detail="end_date cannot be in the future")

    strat = db.get(Strategy, req.strategy_id)
    if not strat:
        raise HTTPException(status_code=404, detail="Strategy not found")
    if strat.name not in SIGNAL_FUNCS:
        raise HTTPException(
            status_code=422, detail=f"Strategy '{strat.name}' has no engine implementation"
        )
    inst = db.get(Instrument, req.instrument_id)
    if not inst:
        raise HTTPException(status_code=404, detail="Instrument not found")

    # Market data (cache first, provider second). HTTP errors propagate; nothing is saved for them.
    bars, meta = get_bars(db, inst, req.interval, _range_for(req.start_date, req.interval))

    bt = Backtest(
        name=f"{strat.name} on {inst.symbol}",
        strategy_id=strat.id,
        instrument_id=inst.id,
        start_date=req.start_date.isoformat(),
        end_date=req.end_date.isoformat(),
        initial_capital=req.initial_capital,
        frequency=req.interval,
        transaction_cost=req.commission_pct,
        slippage=req.slippage_pct,
        status="running",
        metrics={},
        trades=[],
        equity_curve=[],
    )
    db.add(bt)
    db.commit()
    db.refresh(bt)

    def fail(message: str, code: int):
        bt.status = "failed"
        bt.completed_at = datetime.now(timezone.utc)
        bt.metrics = {"run": {"error": message}}
        db.commit()
        raise HTTPException(status_code=code, detail=message)

    try:
        params = _coerce_params(strat.name, req.params)
        full = _frame(bars)
        # Signals are computed on the full history (warm-up), then cut to the window.
        # Signals are prefix-invariant (see tests), so this cannot leak future data.
        signals = compute_signals(strat.name, full, params)
        mask = (full["date"] >= pd.Timestamp(req.start_date)) & (
            full["date"] <= pd.Timestamp(req.end_date)
        )
        window = full[mask].reset_index(drop=True)
        if len(window) < MIN_BARS:
            raise ValueError(
                f"Only {len(window)} bars fall inside {req.start_date} to {req.end_date}; "
                f"at least {MIN_BARS} are needed"
            )
        sig = signals[mask.to_numpy()]

        settings = BacktestSettings(
            initial_capital=req.initial_capital,
            commission_pct=req.commission_pct,
            slippage_pct=req.slippage_pct,
            position_size=req.position_size,
            risk_free_rate=req.risk_free_rate,
            periods_per_year=PERIODS_PER_YEAR[req.interval],
        )
        result = run_backtest(window, sig, settings, symbol=inst.symbol)
    except ValueError as exc:
        fail(str(exc), 422)
    except Exception as exc:
        log.exception("Backtest %s failed", bt.id)
        fail(f"Backtest failed: {exc}", 500)

    warnings = []
    first, last = window["date"].iloc[0], window["date"].iloc[-1]
    if first > pd.Timestamp(req.start_date) + pd.Timedelta(days=7):
        warnings.append(f"Data starts {first.date()}, after the requested start {req.start_date}.")
    if last < pd.Timestamp(req.end_date) - pd.Timedelta(days=7):
        warnings.append(f"Data ends {last.date()}, before the requested end {req.end_date}.")

    base = float(window["close"].iloc[0])
    benchmark = [
        {"t": d.strftime("%Y-%m-%d"), "equity": round(req.initial_capital * float(c) / base, 2)}
        for d, c in zip(window["date"], window["close"])
    ]

    run_info = {
        "params": params,
        "settings": result["settings"],
        "interval": req.interval,
        "bars": result["bars"],
        "start": result["start"],
        "end": result["end"],
        "requested_start": req.start_date.isoformat(),
        "requested_end": req.end_date.isoformat(),
        "data_source": meta["source"],
        "data_fetched_at": meta["fetched_at"],
        "warnings": warnings,
        "benchmark": benchmark,
        "benchmark_note": "Buy and hold from the first bar's close; the strategy enters at the next open.",
        "engine": "vector_engine: long/flat, next-bar-open fills, per-side costs",
        "error": None,
    }
    bt.status = "completed"
    bt.completed_at = datetime.now(timezone.utc)
    bt.metrics = {**result["metrics"], "run": run_info}
    bt.trades = result["trades"]
    bt.equity_curve = result["equity_curve"]
    db.commit()
    db.refresh(bt)
    return _serialize(bt, strat.name, inst.symbol)


from app.core.database import engine as _exp_engine
from app.models.experiment_batch import ExperimentBatch

ExperimentBatch.__table__.create(bind=_exp_engine, checkfirst=True)

DETAIL_KEYS = (
    "total_return", "buy_and_hold_return", "cagr", "sharpe_ratio", "sortino_ratio",
    "calmar_ratio", "max_drawdown", "annualized_volatility", "total_trades",
    "win_rate", "profit_factor", "exposure", "total_fees",
)


class VariantIn(BaseModel):
    strategy_id: int
    params: dict[str, Union[int, float]] = Field(default_factory=dict)
    label: Optional[str] = Field(None, max_length=120)


class ExperimentRunRequest(BaseModel):
    name: str = Field(..., min_length=1, max_length=120)
    instrument_id: int
    interval: Literal["1d", "1wk", "1mo"] = "1d"
    start_date: date
    end_date: date
    initial_capital: float = Field(100_000.0, gt=0)
    commission_pct: float = Field(0.0, ge=0, lt=0.1)
    slippage_pct: float = Field(0.0, ge=0, lt=0.1)
    position_size: float = Field(1.0, gt=0, le=1)
    risk_free_rate: float = Field(0.0, ge=0, lt=1)
    variants: list[VariantIn] = Field(..., min_length=2, max_length=20)


@router.get("/experiments", response_model=dict)
def list_experiments(db: Session = Depends(get_db)):
    """Saved experiments, newest first."""
    rows = db.execute(
        select(ExperimentBatch).order_by(ExperimentBatch.id.desc()).limit(200)
    ).scalars().all()
    symbols = {i.id: i.symbol for i in db.execute(select(Instrument)).scalars()}
    items = [
        {
            "id": r.id,
            "name": r.name,
            "instrument": {"id": r.instrument_id, "symbol": symbols.get(r.instrument_id)},
            "interval": r.interval,
            "start_date": r.start_date,
            "end_date": r.end_date,
            "variant_count": len(r.variants or []),
            "created_at": r.created_at.isoformat() if r.created_at else None,
        }
        for r in rows
    ]
    return {"items": items, "total": len(items)}


@router.post("/experiments", response_model=dict)
def run_experiment(req: ExperimentRunRequest, db: Session = Depends(get_db)):
    """Run every variant through the real backtest engine and save the batch."""
    if not db.get(Instrument, req.instrument_id):
        raise HTTPException(status_code=404, detail="Instrument not found")

    variants = []
    first_error = None
    for v in req.variants:
        strat = db.get(Strategy, v.strategy_id)
        entry = {
            "label": v.label or (strat.name if strat else f"Strategy {v.strategy_id}"),
            "strategy_id": v.strategy_id,
            "params": v.params,
            "backtest_id": None,
            "error": None,
        }
        try:
            res = run_backtest_endpoint(
                BacktestRunRequest(
                    strategy_id=v.strategy_id,
                    instrument_id=req.instrument_id,
                    interval=req.interval,
                    start_date=req.start_date,
                    end_date=req.end_date,
                    params=v.params,
                    initial_capital=req.initial_capital,
                    commission_pct=req.commission_pct,
                    slippage_pct=req.slippage_pct,
                    position_size=req.position_size,
                    risk_free_rate=req.risk_free_rate,
                ),
                db,
            )
            entry["backtest_id"] = res["id"]
        except HTTPException as exc:
            entry["error"] = str(exc.detail)
            first_error = first_error or entry["error"]
        variants.append(entry)

    if not any(e["backtest_id"] for e in variants):
        raise HTTPException(status_code=422, detail=first_error or "No variant could be run")

    batch = ExperimentBatch(
        name=req.name.strip(),
        instrument_id=req.instrument_id,
        interval=req.interval,
        start_date=req.start_date.isoformat(),
        end_date=req.end_date.isoformat(),
        settings={
            "initial_capital": req.initial_capital,
            "commission_pct": req.commission_pct,
            "slippage_pct": req.slippage_pct,
            "position_size": req.position_size,
            "risk_free_rate": req.risk_free_rate,
        },
        variants=variants,
    )
    db.add(batch)
    db.commit()
    db.refresh(batch)
    return get_experiment(batch.id, db)


@router.get("/experiments/{experiment_id}", response_model=dict)
def get_experiment(experiment_id: int, db: Session = Depends(get_db)):
    """One experiment with each variant's metrics and growth-of-100 curve."""
    ex = db.get(ExperimentBatch, experiment_id)
    if not ex:
        raise HTTPException(status_code=404, detail="Experiment not found")
    inst = db.get(Instrument, ex.instrument_id)

    out = []
    benchmark = None
    for v in ex.variants or []:
        item = dict(v)
        item["metrics"] = None
        item["curve"] = []
        bid = v.get("backtest_id")
        bt = db.get(Backtest, bid) if bid else None
        if bt and bt.status == "completed":
            stored = dict(bt.metrics or {})
            run = stored.pop("run", {})
            item["metrics"] = {k: stored.get(k) for k in DETAIL_KEYS}
            pts = [pt for pt in (bt.equity_curve or []) if pt.get("equity") is not None]
            if pts:
                base = pts[0]["equity"]
                item["curve"] = [{"t": pt["t"], "v": round(pt["equity"] / base * 100, 3)} for pt in pts]
            bench = run.get("benchmark") or []
            if benchmark is None and bench:
                b0 = bench[0]["equity"]
                benchmark = [{"t": pt["t"], "v": round(pt["equity"] / b0 * 100, 3)} for pt in bench]
        out.append(item)

    return {
        "id": ex.id,
        "name": ex.name,
        "instrument": {"id": ex.instrument_id, "symbol": inst.symbol if inst else None},
        "interval": ex.interval,
        "start_date": ex.start_date,
        "end_date": ex.end_date,
        "settings": ex.settings or {},
        "created_at": ex.created_at.isoformat() if ex.created_at else None,
        "variants": out,
        "benchmark": benchmark or [],
    }


@router.get("/strategy-params", response_model=dict)
def strategy_params(db: Session = Depends(get_db)):
    """Engine-defined parameters and defaults for every strategy the engine can run."""
    ensure_builtin_strategies(db)
    rows = db.execute(select(Strategy)).scalars().all()
    out = []
    for st in rows:
        if st.name in SIGNAL_FUNCS:
            out.append({
                "id": st.id,
                "name": st.name,
                "description": st.description,
                "params": default_params(st.name),
            })
    return {"items": out}


@router.get("/{backtest_id}/risk", response_model=dict)
def backtest_risk(backtest_id: int, db: Session = Depends(get_db)):
    """Risk analytics computed from a saved backtest's real equity curve."""
    import math

    import numpy as np

    from quant_engine.backtesting.vector_engine import compute_metrics

    def nf(x):
        x = float(x)
        return x if math.isfinite(x) else None

    bt = db.get(Backtest, backtest_id)
    if not bt:
        raise HTTPException(status_code=404, detail="Backtest not found")
    curve = bt.equity_curve or []
    if bt.status != "completed" or len(curve) < 30:
        raise HTTPException(
            status_code=422,
            detail="This backtest has no completed equity curve (at least 30 bars are needed)",
        )

    ppy = PERIODS_PER_YEAR.get(bt.frequency, 252)
    stored = bt.metrics or {}
    rf = float(((stored.get("run") or {}).get("settings") or {}).get("risk_free_rate", 0.0))

    equity = np.array([float(pt["equity"]) for pt in curve])
    dates = [pt["t"] for pt in curve]
    initial = float(bt.initial_capital)
    base, dd = compute_metrics(equity, initial, ppy, rf)

    prev = np.concatenate(([initial], equity[:-1]))
    r = equity / prev - 1.0
    n = len(r)

    def tail(level):
        q = float(np.quantile(r, 1.0 - level))
        t = r[r <= q]
        return nf(-q), nf(-float(t.mean())), int(t.size)

    var95, cvar95, k95 = tail(0.95)
    var99, cvar99, k99 = tail(0.99)

    win = max(5, min(30, n // 4))
    return_series = pd.Series(r)
    rv = return_series.rolling(win).std(ddof=1).to_numpy() * math.sqrt(ppy)
    rolling = [{"t": dates[i], "value": nf(rv[i] * 100)} for i in range(n) if math.isfinite(rv[i])]

    excess = return_series - rf / ppy
    roll_mean = excess.rolling(win).mean()
    roll_std = excess.rolling(win).std(ddof=1)
    roll_sharpe = (roll_mean / roll_std * math.sqrt(ppy)).to_numpy()
    rolling_sharpe = [
        {"t": dates[i], "value": nf(roll_sharpe[i])}
        for i in range(n) if math.isfinite(roll_sharpe[i])
    ]

    monthly_frame = pd.DataFrame({"date": pd.to_datetime(dates), "return": r})
    monthly_frame["year"] = monthly_frame["date"].dt.year
    monthly_frame["month"] = monthly_frame["date"].dt.month
    monthly = monthly_frame.groupby(["year", "month"])["return"].apply(
        lambda values: float((1.0 + values).prod() - 1.0)
    )
    monthly_returns = [
        {"year": int(year), "month": int(month), "return": nf(value)}
        for (year, month), value in monthly.items()
    ]

    closed_trades = [t for t in (bt.trades or []) if not t.get("open")]
    trade_returns = [float(t["return_pct"]) for t in closed_trades if t.get("return_pct") is not None]
    holding_bars = [int(t["bars_held"]) for t in closed_trades if t.get("bars_held") is not None]
    trade_histogram = []
    if trade_returns:
        trade_counts, trade_edges = np.histogram(trade_returns, bins=min(12, max(4, len(trade_returns))))
        trade_histogram = [
            {"lo": nf(trade_edges[i]), "hi": nf(trade_edges[i + 1]), "count": int(trade_counts[i])}
            for i in range(len(trade_counts))
        ]
    holding_histogram = []
    if holding_bars:
        hold_counts, hold_edges = np.histogram(holding_bars, bins=min(10, max(3, len(holding_bars))))
        holding_histogram = [
            {"lo": nf(hold_edges[i]), "hi": nf(hold_edges[i + 1]), "count": int(hold_counts[i])}
            for i in range(len(hold_counts))
        ]

    longest = streak = 0
    for v in dd:
        streak = streak + 1 if v < -1e-12 else 0
        longest = max(longest, streak)

    nonzero = r[np.abs(r) > 1e-12]
    flat_excluded = nonzero.size >= 10
    sample = nonzero if flat_excluded else r
    counts, edges = np.histogram(sample, bins=25)
    hist = [
        {"lo": nf(edges[i]), "hi": nf(edges[i + 1]), "count": int(counts[i])}
        for i in range(len(counts))
    ]

    zero_share = float((np.abs(r) <= 1e-12).mean())
    series = pd.Series(r)
    metrics = {
        **base,
        "var_95": var95,
        "cvar_95": cvar95,
        "var_99": var99,
        "cvar_99": cvar99,
        "worst_bar": nf(r.min()),
        "best_bar": nf(r.max()),
        "skew": nf(series.skew()),
        "excess_kurtosis": nf(series.kurt()),
        "longest_drawdown_bars": longest,
        "current_drawdown": nf(dd[-1]),
        "exposure": stored.get("exposure"),
        "zero_return_share": nf(zero_share),
        "observations": n,
    }

    warnings = []
    if k99 < 10:
        warnings.append(f"99% VaR/CVaR rest on only {k99} tail bars; treat them as rough estimates.")
    elif k95 < 10:
        warnings.append(f"95% VaR/CVaR rest on only {k95} tail bars; treat them as rough estimates.")
    if zero_share > 0.3:
        warnings.append(
            f"{zero_share:.0%} of bars had zero return (strategy was flat). "
            "That lowers VaR and volatility versus holding the instrument itself."
        )
    if n < 120:
        warnings.append(f"Only {n} bars; risk estimates are unstable below about 120 bars.")

    assumptions = [
        "Returns are simple per-bar returns of the backtest equity curve, flat bars included.",
        "VaR and CVaR use historical simulation at a one-bar horizon, shown as a positive loss fraction of equity.",
        f"Sharpe, Sortino and volatility are annualised with {ppy} bars per year; risk-free rate {rf:.2%}.",
        "Sortino uses root-mean-square of below-target returns. Volatility uses the sample standard deviation.",
        "Max drawdown is peak-to-trough on the equity curve, starting from initial capital.",
        f"Rolling volatility uses a {win}-bar window.",
    ]
    if flat_excluded:
        assumptions.append("The distribution chart leaves out exact-zero (flat) bars so the tails stay visible.")

    strat = db.get(Strategy, bt.strategy_id)
    inst = db.get(Instrument, bt.instrument_id)
    return {
        "id": bt.id,
        "name": bt.name,
        "strategy": {"id": bt.strategy_id, "name": strat.name if strat else None},
        "instrument": {"id": bt.instrument_id, "symbol": inst.symbol if inst else None},
        "interval": bt.frequency,
        "start": dates[0],
        "end": dates[-1],
        "bars": n,
        "metrics": metrics,
        "drawdown": [{"t": dates[i], "value": nf(dd[i] * 100)} for i in range(n)],
        "rolling_vol": rolling,
        "rolling_sharpe": rolling_sharpe,
        "rolling_window": win,
        "monthly_returns": monthly_returns,
        "trade_analysis": {
            "closed_trades": len(closed_trades),
            "average_return": nf(float(np.mean(trade_returns))) if trade_returns else None,
            "median_return": nf(float(np.median(trade_returns))) if trade_returns else None,
            "average_holding_bars": nf(float(np.mean(holding_bars))) if holding_bars else None,
            "median_holding_bars": nf(float(np.median(holding_bars))) if holding_bars else None,
            "return_histogram": trade_histogram,
            "holding_histogram": holding_histogram,
        },
        "histogram": hist,
        "assumptions": assumptions,
        "warnings": warnings,
    }


@router.get("/{backtest_id}", response_model=dict)
def get_backtest(backtest_id: int, db: Session = Depends(get_db)):
    """Fetch one saved backtest with its full equity curve and trades."""
    bt = db.get(Backtest, backtest_id)
    if not bt:
        raise HTTPException(status_code=404, detail="Backtest not found")
    strat = db.get(Strategy, bt.strategy_id)
    inst = db.get(Instrument, bt.instrument_id)
    return _serialize(bt, strat.name if strat else None, inst.symbol if inst else None)

class OutOfSampleRequest(BacktestRunRequest):
    """Chronological holdout split; parameters are fixed before the test window."""
    train_fraction: float = Field(0.7, gt=0.5, lt=0.9)


@router.post("/validate", response_model=dict)
def validate_out_of_sample(req: OutOfSampleRequest, db: Session = Depends(get_db)):
    """Run fixed parameters on chronological in-sample and untouched out-of-sample windows.

    Each segment is saved as a normal backtest so the user can inspect its full diagnostics.
    This is a holdout evaluation, not parameter optimization or walk-forward validation.
    """
    if req.start_date >= req.end_date:
        raise HTTPException(status_code=422, detail="start_date must be before end_date")
    if req.end_date > date.today():
        raise HTTPException(status_code=422, detail="end_date cannot be in the future")

    span_days = (req.end_date - req.start_date).days
    split_date = req.start_date + timedelta(days=int(span_days * req.train_fraction))
    test_start = split_date + timedelta(days=1)
    minimum_days = {"1d": 60, "1wk": 240, "1mo": 900}[req.interval]
    if (
        (split_date - req.start_date).days < minimum_days
        or (req.end_date - test_start).days < minimum_days
    ):
        raise HTTPException(
            status_code=422,
            detail=(
                f"Choose a longer date range for {req.interval} bars. "
                f"Each segment needs at least about {minimum_days} calendar days to support 30 observations."
            ),
        )

    common = req.dict(exclude={"train_fraction"})
    in_sample = run_backtest_endpoint(
        BacktestRunRequest(**{**common, "start_date": req.start_date, "end_date": split_date}),
        db,
    )
    out_of_sample = run_backtest_endpoint(
        BacktestRunRequest(**{**common, "start_date": test_start, "end_date": req.end_date}),
        db,
    )
    return {
        "method": "chronological_holdout",
        "train_fraction": req.train_fraction,
        "split_date": split_date.isoformat(),
        "in_sample": in_sample,
        "out_of_sample": out_of_sample,
        "interpretation": (
            "The same fixed strategy parameters were evaluated on two non-overlapping chronological windows. "
            "The out-of-sample segment was not used to choose parameters. This is a single holdout test, "
            "not walk-forward optimization, and does not eliminate selection bias."
        ),
    }

