"""Backtesting API: runs the vectorised engine on cached market data and persists the results.

Nothing here fabricates data: provider failures surface as 404/502, failed runs are stored as
'failed' with their error message, and no result is ever synthesised.
"""
import logging
import sys
from datetime import date, datetime, timezone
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


@router.get("/{backtest_id}", response_model=dict)
def get_backtest(backtest_id: int, db: Session = Depends(get_db)):
    """Fetch one saved backtest with its full equity curve and trades."""
    bt = db.get(Backtest, backtest_id)
    if not bt:
        raise HTTPException(status_code=404, detail="Backtest not found")
    strat = db.get(Strategy, bt.strategy_id)
    inst = db.get(Instrument, bt.instrument_id)
    return _serialize(bt, strat.name if strat else None, inst.symbol if inst else None)
