"""Market data API routes for Veyra Quant."""

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session
from sqlalchemy import select, func
from datetime import datetime, timedelta
from typing import List, Optional, Dict

from app.core.database import get_db
from app.models.instrument import Instrument
from app.models.price_bar import PriceBar

router = APIRouter(prefix="/v1/markets", tags=["markets"])

# Range-to-cutoff mapping
RANGE_CUTOFF_DAYS = {
    "1mo": 30,
    "3mo": 90,
    "6mo": 180,
    "1y": 365,
    "5y": 1825,
    "max": None,
}

# Valid intervals (1h removed per cache design)
VALID_INTERVALS = ["1d", "1wk", "1mo"]

# Cache freshness thresholds per interval
CACHE_FRESHNESS_DAYS = {
    "1d": 4,
    "1wk": 10,
    "1mo": 40,
}


def get_cutoff_from_range(range_str: str) -> Optional[datetime]:
    """Compute cutoff datetime from range string."""
    days = RANGE_CUTOFF_DAYS.get(range_str)
    if days is None:
        return None
    return datetime.utcnow() - timedelta(days=days)


def get_bars(db, inst, interval, range_str):
    """Get price bars, using cache with range-aware cutoff, refetching if needed.
    
    Returns (bars_list, meta_dict).
    """
    from app.services.price_history import get_bars as _service_get_bars
    return _service_get_bars(db, inst, interval, range_str)


import re as _re

from pydantic import BaseModel as _AddBase


class AddInstrumentRequest(_AddBase):
    symbol: str


QUOTE_CLASS = {
    "EQUITY": "equity",
    "ETF": "etf",
    "CURRENCY": "forex",
    "CRYPTOCURRENCY": "crypto",
    "FUTURE": "commodity",
    "INDEX": "index",
    "MUTUALFUND": "fund",
}


def resolve_asset_class(history_metadata: dict, info: dict) -> tuple[str, str]:
    """Resolve supported asset class, preferring chart metadata over quote-summary info."""
    quote_type = str(
        (history_metadata or {}).get("instrumentType")
        or (info or {}).get("quoteType")
        or ""
    ).upper()
    return quote_type, QUOTE_CLASS.get(quote_type)


@router.post("/", response_model=dict, status_code=201)
def add_instrument(req: AddInstrumentRequest, db: Session = Depends(get_db)):
    """Add an instrument after confirming Yahoo Finance has real price data for it."""
    import yfinance as yf

    symbol = req.symbol.strip().upper()
    if not _re.fullmatch(r"[A-Z0-9.\-=^]{1,15}", symbol):
        raise HTTPException(status_code=422, detail="Ticker may use letters, digits and . - = ^ only (max 15)")
    if db.execute(select(Instrument).where(Instrument.symbol == symbol)).scalar_one_or_none():
        raise HTTPException(status_code=409, detail=f"{symbol} is already in the database")

    try:
        ticker = yf.Ticker(symbol)
        hist = ticker.history(period="1mo", interval="1d", auto_adjust=True)
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"Data provider error for {symbol}: {exc}") from exc
    if hist is None or hist.empty or "Close" not in hist.columns:
        raise HTTPException(status_code=404, detail=f"No price data found for {symbol}. Check the ticker.")

    # Yahoo's quote-summary/info endpoint can fail independently of the chart
    # endpoint. The history response already contains instrumentType metadata,
    # so prefer that source and keep .info as a fallback for descriptive fields.
    try:
        history_metadata = ticker.history_metadata or {}
    except Exception:
        history_metadata = {}

    try:
        info = ticker.info or {}
    except Exception:
        info = {}

    quote_type, asset_class = resolve_asset_class(history_metadata, info)
    if asset_class is None:
        raise HTTPException(
            status_code=422,
            detail=(
                f"Could not determine the instrument type for {symbol} (provider said '{quote_type or 'nothing'}'). "
                f"Try again, or use a type the app supports: {', '.join(sorted(set(QUOTE_CLASS.values())))}."
            ),
        )

    values = {
        "symbol": symbol,
        "name": info.get("longName") or info.get("shortName") or symbol,
        "asset_class": asset_class,
        "exchange": (
            info.get("fullExchangeName")
            or info.get("exchange")
            or history_metadata.get("exchangeName")
            or "UNKNOWN"
        ),
    }
    currency = info.get("currency") or history_metadata.get("currency")
    if currency:
        values["currency"] = currency

    cols = {c.name: c for c in Instrument.__table__.columns}
    values = {k: v for k, v in values.items() if k in cols}
    missing = [
        c.name
        for c in cols.values()
        if not c.nullable
        and not c.primary_key
        and c.default is None
        and c.server_default is None
        and c.name not in values
    ]
    if missing:
        raise HTTPException(status_code=500, detail=f"Instrument table also needs values for: {missing}")

    inst = Instrument(**values)
    try:
        db.add(inst)
        db.commit()
        db.refresh(inst)
    except Exception as exc:
        db.rollback()
        raise HTTPException(status_code=500, detail=f"Could not save {symbol}: {exc}") from exc

    return {
        "id": inst.id,
        "symbol": inst.symbol,
        "name": values["name"],
        "asset_class": asset_class,
        "exchange": values["exchange"],
    }


@router.get("/{symbol}/regimes", response_model=dict)
def get_regimes(
    symbol: str,
    interval: str = Query("1d", description="1d or 1wk"),
    range: str = Query("5y", description="5y or max (regimes need long history)"),
    db: Session = Depends(get_db),
):
    """Causal ensemble regime classification (trend + volatility + walk-forward K-Means)."""
    import sys
    from pathlib import Path

    root = str(Path(__file__).resolve().parents[4])
    if root not in sys.path:
        sys.path.insert(0, root)

    import pandas as pd
    from app.services.price_history import get_bars
    from quant_engine.regimes.ensemble import analyze

    if interval not in ("1d", "1wk"):
        raise HTTPException(status_code=422, detail="Regimes support interval 1d or 1wk")
    inst = db.execute(select(Instrument).where(Instrument.symbol == symbol)).scalar_one_or_none()
    if not inst:
        raise HTTPException(status_code=404, detail=f"Instrument {symbol} not found")

    bars, meta = get_bars(db, inst, interval, range)
    df = pd.DataFrame(bars).rename(columns={"t": "date"})
    df["date"] = pd.to_datetime(df["date"], utc=True).dt.tz_localize(None)
    df = df[["date", "close"]].dropna().sort_values("date").drop_duplicates("date").reset_index(drop=True)

    try:
        result = analyze(df, interval)
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc

    result.update({
        "symbol": inst.symbol,
        "interval": interval,
        "range": range,
        "data_source": meta["source"],
        "data_fetched_at": meta["fetched_at"],
    })
    return result


@router.get("/research", response_model=dict)
def research(
    symbols: str = Query(..., description="2 to 6 comma-separated symbols"),
    interval: str = Query("1d", description="1d or 1wk"),
    range: str = Query("5y", description="6mo, 1y, 5y or max"),
    db: Session = Depends(get_db),
):
    """Compare 2-6 instruments on identical dates: growth, statistics and correlations."""
    import math

    import numpy as np
    import pandas as pd

    from app.services.price_history import get_bars

    if interval not in ("1d", "1wk"):
        raise HTTPException(status_code=422, detail="Research supports interval 1d or 1wk")
    if range not in ("6mo", "1y", "5y", "max"):
        raise HTTPException(status_code=422, detail="range must be 6mo, 1y, 5y or max")

    syms: list[str] = []
    for part in symbols.split(","):
        sym = part.strip().upper()
        if sym and sym not in syms:
            syms.append(sym)
    if not 2 <= len(syms) <= 6:
        raise HTTPException(status_code=422, detail="Pick between 2 and 6 different instruments")
    ppy = 252 if interval == "1d" else 52

    def nf(x):
        try:
            x = float(x)
        except (TypeError, ValueError):
            return None
        return x if math.isfinite(x) else None

    closes = {}
    names = {}
    counts = {}
    sources = set()
    for sym in syms:
        inst = db.execute(select(Instrument).where(Instrument.symbol == sym)).scalar_one_or_none()
        if not inst:
            raise HTTPException(status_code=404, detail=f"Instrument {sym} not found")
        bars, meta = get_bars(db, inst, interval, range)
        series = pd.Series(
            {pd.Timestamp(b["t"][:10]): b["close"] for b in bars if b.get("close") is not None},
            dtype=float,
        ).sort_index()
        closes[sym] = series
        names[sym] = inst.name
        counts[sym] = int(series.size)
        sources.add(meta["source"])

    df = pd.concat(closes, axis=1, join="inner").dropna()
    n = len(df)
    if n < 60:
        raise HTTPException(
            status_code=422,
            detail=(
                f"Only {n} dates where every selected instrument has a price; at least 60 are needed. "
                "Choose a longer history or instruments that trade on the same days."
            ),
        )
    rets = df.pct_change().dropna()
    m = len(rets)
    years = max((df.index[-1] - df.index[0]).days / 365.25, 1e-9)

    stats = []
    for sym in syms:
        c = df[sym].to_numpy(float)
        r = rets[sym].to_numpy(float)
        rs = pd.Series(r)
        sd = float(np.std(r, ddof=1))
        dd = c / np.maximum.accumulate(c) - 1.0
        stats.append({
            "symbol": sym,
            "name": names[sym],
            "last_close": nf(c[-1]),
            "total_return": nf(c[-1] / c[0] - 1.0),
            "cagr": nf((c[-1] / c[0]) ** (1.0 / years) - 1.0),
            "volatility": nf(sd * math.sqrt(ppy)),
            "sharpe": nf(float(np.mean(r)) / sd * math.sqrt(ppy)) if sd > 1e-12 else None,
            "max_drawdown": nf(dd.min()),
            "current_drawdown": nf(dd[-1]),
            "var_95": nf(-np.quantile(r, 0.05)),
            "worst_bar": nf(r.min()),
            "best_bar": nf(r.max()),
            "pct_up": nf((r > 0).mean()),
            "skew": nf(rs.skew()),
            "excess_kurtosis": nf(rs.kurt()),
            "autocorr_1": nf(rs.autocorr(1)),
        })

    step = max(1, math.ceil(n / 1500))
    sel = df.iloc[::step]
    if (n - 1) % step != 0:
        sel = pd.concat([sel, df.iloc[[-1]]])
    sel_dates = sel.index.strftime("%Y-%m-%d").tolist()
    growth = []
    for sym in syms:
        vals = (sel[sym] / float(df[sym].iloc[0]) * 100.0).tolist()
        growth.append({
            "symbol": sym,
            "points": [{"t": t, "v": round(v, 3)} for t, v in zip(sel_dates, vals)],
        })

    corr = rets.corr()
    matrix = [[nf(corr.loc[a, b]) for b in syms] for a in syms]

    win = max(20, min(60, m // 4))
    roll = rets[syms[0]].rolling(win).corr(rets[syms[1]]).dropna()
    rstep = max(1, math.ceil(len(roll) / 1500))
    roll = roll.iloc[::rstep]
    rolling_points = [
        {"t": d, "v": nf(v)}
        for d, v in zip(roll.index.strftime("%Y-%m-%d").tolist(), roll.tolist())
    ]

    warnings = []
    shortest = min(counts.values())
    if n < 0.8 * shortest:
        warnings.append(
            f"Only dates where every instrument traded are used: {n} of the shortest series' {shortest} dates remain. "
            "Trading calendars differ (for example crypto trades weekends, stocks do not)."
        )
    if m < 120:
        warnings.append(f"Only {m} return observations; every statistic here is unstable below about 120.")

    assumptions = [
        "Only dates where all selected instruments have a price are used, so every instrument is measured over exactly the same window.",
        f"Returns are simple per-bar returns of adjusted closes ({interval}).",
        f"Volatility and Sharpe are annualised with {ppy} bars per year; Sharpe assumes a 0% risk-free rate. CAGR uses calendar time ({years:.1f} years).",
        "VaR is the 5th-percentile one-bar loss from history. Max drawdown is peak-to-trough on closes.",
        f"Correlation is Pearson on bar returns. With {m} observations, a correlation within about ±{2 / math.sqrt(m):.2f} of zero cannot be told apart from zero.",
        f"Correlations change over time and tend to rise in sell-offs. The rolling chart uses a {win}-bar window.",
        "These are descriptive statistics of the past. They are not forecasts.",
    ]

    return {
        "symbols": syms,
        "interval": interval,
        "range": range,
        "start": df.index[0].strftime("%Y-%m-%d"),
        "end": df.index[-1].strftime("%Y-%m-%d"),
        "bars": n,
        "returns": m,
        "years": nf(years),
        "data_source": ", ".join(sorted(sources)),
        "stats": stats,
        "growth": growth,
        "correlation": {"symbols": syms, "matrix": matrix},
        "rolling": {"pair": [syms[0], syms[1]], "window": win, "points": rolling_points},
        "warnings": warnings,
        "assumptions": assumptions,
    }


@router.get("/{symbol}/history", response_model=dict)
def get_instrument_history(
    symbol: str,
    interval: str = Query("1d", description="Time interval: 1d, 1wk, 1mo"),
    range: str = Query("1y", description="Data range: 1mo, 3mo, 6mo, 1y, 5y, max"),
    db: Session = Depends(get_db),
):
    """Get historical price data for an instrument from yfinance, with SQLite caching.

    Returns OHLCV bars and metadata.
    Supported intervals: 1d, 1wk, 1mo (and 1h only if yfinance range limits allow).
    Supported ranges: 1mo, 3mo, 6mo, 1y, 5y, max.
    """
    import yfinance as yf
    from datetime import datetime, timedelta
    from app.core.database import SessionLocal, engine
    from sqlalchemy.orm import Session

    # Look up instrument by symbol
    from app.models.instrument import Instrument as InstModel
    stmt = select(InstModel).where(InstModel.symbol == symbol)
    inst = db.execute(stmt).scalar_one_or_none()
    if not inst:
        raise HTTPException(status_code=404, detail=f"Instrument {symbol} not found")

    # Validate interval
    if interval not in VALID_INTERVALS:
        raise HTTPException(
            status_code=422,
            detail=f"Invalid interval. Must be one of: {', '.join(VALID_INTERVALS)}"
        )

    # Validate range
    if range not in ["1mo", "3mo", "6mo", "1y", "5y", "max"]:
        raise HTTPException(
            status_code=422,
            detail=f"Invalid range. Must be one of: {', '.join(["1mo", "3mo", "6mo", "1y", "5y", "max"])}"
        )

    bars, meta = get_bars(db, inst, interval, range)
    return {"bars": bars, "meta": meta}


@router.get("/{symbol}/indicators", response_model=dict)
def get_instrument_indicators(
    symbol: str,
    interval: str = Query("1d", description="Time interval: 1d, 1wk, 1mo"),
    range: str = Query("1y", description="Data range: 1mo, 3mo, 6mo, 1y, 5y, max"),
    sma: str = Query("", description="SMA periods, comma-separated (e.g., 20,50)"),
    ema: str = Query("", description="EMA periods, comma-separated (e.g., 20)"),
    rsi: str = Query("", description="RSI period (e.g., 14)"),
    bb: str = Query("", description="BB num_std, comma-separated (e.g., 20,2)"),
    db: Session = Depends(get_db),
):
    """Compute technical indicators for an instrument.

    Each value series is aligned to bar timestamps with null for the warm-up period.
    No look-ahead (all indicators use only past and current bars).
    """
    import yfinance as yf
    import pandas as pd
    import numpy as np
    from datetime import datetime

    from app.core.database import SessionLocal, engine
    from app.models.instrument import Instrument as InstModel
    from app.models.price_bar import PriceBar

    # Look up instrument by symbol
    stmt = select(InstModel).where(InstModel.symbol == symbol)
    inst = db.execute(stmt).scalar_one_or_none()
    if not inst:
        raise HTTPException(status_code=404, detail=f"Instrument {symbol} not found")

    # Validate interval
    if interval not in VALID_INTERVALS:
        raise HTTPException(
            status_code=422,
            detail=f"Invalid interval. Must be one of: {', '.join(VALID_INTERVALS)}"
        )

    # Validate range
    if range not in ["1mo", "3mo", "6mo", "1y", "5y", "max"]:
        raise HTTPException(
            status_code=422,
            detail=f"Invalid range. Must be one of: {', '.join(["1mo", "3mo", "6mo", "1y", "5y", "max"])}"
        )

    bars, meta = get_bars(db, inst, interval, range)

    if not bars:
        raise HTTPException(status_code=404, detail=f"No price data available for {symbol}")

    # Convert to pandas Series for indicator calculation
    close_series = pd.Series(
        [bar["close"] for bar in bars],
        index=pd.to_datetime([bar["t"] for bar in bars])
    )

    # Parse indicator parameters
    sma_periods = [int(p) for p in sma.split(",") if p.strip()] if sma else []
    ema_periods = [int(p) for p in ema.split(",") if p.strip()] if ema else []
    rsi_period = int(rsi) if rsi else 14
    bb_num_stds = [float(p) for p in bb.split(",") if p.strip()] if bb else [20, 2.0]

    # Calculate indicators using quant_engine
    from quant_engine.indicators.indicators import TechnicalIndicators
    indicators = TechnicalIndicators()

    # Calculate SMA
    sma_results = {}
    for period in sma_periods:
        sma_values = indicators.sma(close_series, window=period).tolist()
        sma_dict = {}
        for i, bar in enumerate(bars):
            if i >= len(sma_values) or pd.isna(sma_values[i]):
                sma_dict[bar["t"]] = None
            else:
                sma_dict[bar["t"]] = float(sma_values[i])
        sma_results[f"sma_{period}"] = sma_dict

    # Calculate EMA
    ema_results = {}
    for period in ema_periods:
        ema_values = indicators.ema(close_series, window=period).tolist()
        ema_dict = {}
        for i, bar in enumerate(bars):
            if i >= len(ema_values) or pd.isna(ema_values[i]):
                ema_dict[bar["t"]] = None
            else:
                ema_dict[bar["t"]] = float(ema_values[i])
        ema_results[f"ema_{period}"] = ema_dict

    # Calculate RSI (Wilder smoothing)
    rsi_values = indicators.rsi(close_series, window=rsi_period).tolist()
    rsi_dict = {}
    for i, bar in enumerate(bars):
        if i >= len(rsi_values) or pd.isna(rsi_values[i]):
            rsi_dict[bar["t"]] = None
        else:
            rsi_dict[bar["t"]] = float(rsi_values[i])
    rsi_results = {"rsi_" + str(rsi_period): rsi_dict}

    # Calculate Bollinger Bands (population std)
    bb_results = {}
    for std in bb_num_stds:
        bb_values = indicators.bb(close_series, window=20, num_std=std)
        bb_dict = {}
        for i, bar in enumerate(bars):
            middle = bb_values["middle"].iloc[i] if i < len(bb_values["middle"]) else None
            upper = bb_values["upper"].iloc[i] if i < len(bb_values["upper"]) else None
            lower = bb_values["lower"].iloc[i] if i < len(bb_values["lower"]) else None
            if middle is not None:
                bb_dict[bar["t"]] = {
                    "middle": float(middle),
                    "upper": float(upper) if upper is not None else None,
                    "lower": float(lower) if lower is not None else None,
                }
            else:
                bb_dict[bar["t"]] = None
        bb_results[f"bb_{std}std"] = bb_dict

    # Format response
    result = {
        "symbol": symbol,
        "interval": interval,
        "range": range,
        "bars_count": len(bars),
        "sma": sma_results,
        "ema": ema_results,
        "rsi": rsi_results,
        "bb": bb_results,
    }

    return result


@router.get("/", response_model=dict)
def list_instruments(
    asset_class: Optional[str] = Query(
        None,
        description="Filter by asset class (equity, crypto, forex, commodity, index)",
    ),
    search: Optional[str] = Query(
        None,
        description="Search by instrument symbol or name",
    ),
    limit: int = 100,
    offset: int = 0,
    db: Session = Depends(get_db),
):
    """List instruments with optional filtering and search."""
    from datetime import datetime

    query = select(Instrument)
    count_query = select(func.count()).select_from(Instrument)

    if asset_class:
        query = query.where(Instrument.asset_class == asset_class)
        count_query = count_query.where(Instrument.asset_class == asset_class)

    if search:
        query = query.where(
            Instrument.symbol.ilike(f"%{search}%")
            | Instrument.name.ilike(f"%{search}%")
        )
        count_query = count_query.where(
            Instrument.symbol.ilike(f"%{search}%")
            | Instrument.name.ilike(f"%{search}%")
        )

    total_result = db.execute(count_query)
    total = total_result.scalar()

    query = query.offset(offset).limit(limit)
    result = db.execute(query)
    instruments = result.scalars().all()

    # Get cached bars for computing last_close and day_change_pct
    now = datetime.utcnow()
    bars_query = select(PriceBar).where(PriceBar.instrument_id.in_([inst.id for inst in instruments]))
    bar_result = db.execute(bars_query)
    bars = bar_result.scalars().all()

    # Build map of instrument_id -> list of bars sorted by timestamp
    bars_by_instrument: Dict[int, List] = {}
    for bar in bars:
        ib = bar.instrument_id
        if ib not in bars_by_instrument:
            bars_by_instrument[ib] = []
        bars_by_instrument[ib].append(bar)

    # Sort each instrument's bars by timestamp (ascending)
    for ib in bars_by_instrument:
        bars_by_instrument[ib].sort(key=lambda b: b.timestamp)

    items = []
    for inst in instruments:
        inst_bars = bars_by_instrument.get(inst.id, [])
        if inst_bars:
            # Get the most recent bar
            latest_bar = inst_bars[-1]
            last_close = latest_bar.close
            
            # Compute day_change_pct using the two most recent bars
            day_change_pct = None
            if len(inst_bars) >= 2:
                prior_bar = inst_bars[-2]
                if latest_bar.close and prior_bar.close and prior_bar.close != 0:
                    day_change_pct = (latest_bar.close - prior_bar.close) / prior_bar.close
            
            # Determine source from most recent bar's meta
            source = "cache"
            fetched_at = latest_bar.fetched_at.isoformat() if latest_bar.fetched_at else None
            
            items.append(
                {
                    "id": inst.id,
                    "symbol": inst.symbol,
                    "name": inst.name,
                    "asset_class": inst.asset_class,
                    "exchange": inst.exchange,
                    "currency": inst.currency,
                    "description": inst.description,
                    "last_close": last_close,
                    "day_change_pct": day_change_pct,
                    "meta": {"source": source, "fetched_at": fetched_at},
                }
            )
        else:
            items.append(
                {
                    "id": inst.id,
                    "symbol": inst.symbol,
                    "name": inst.name,
                    "asset_class": inst.asset_class,
                    "exchange": inst.exchange,
                    "currency": inst.currency,
                    "description": inst.description,
                    "last_close": None,
                    "day_change_pct": None,
                    "meta": {"source": None, "fetched_at": None},
                }
            )

    return {"items": items, "total": total, "page": (offset // limit) + 1 if limit > 0 else 1, "page_size": len(items)}


@router.get("/{instrument_id}", response_model=dict)
def get_instrument(
    instrument_id: int,
    db: Session = Depends(get_db),
):
    """Get a specific instrument by ID."""
    from app.models import PriceBar
    from sqlalchemy import select
    from datetime import datetime

    result = db.get(Instrument, instrument_id)
    if not result:
        raise HTTPException(status_code=404, detail="Instrument not found")

    # Get latest cached price bar
    latest_bar = db.execute(
        select(PriceBar).where(PriceBar.instrument_id == instrument_id)
        .order_by(PriceBar.timestamp.desc())
        .limit(1)
    ).scalar_one_or_none()

    # Compute day_change_pct if we have at least 2 recent bars
    day_change_pct = None
    if latest_bar:
        prior_bar = db.execute(
            select(PriceBar).where(PriceBar.instrument_id == instrument_id)
            .order_by(PriceBar.timestamp.desc())
            .offset(1)
            .limit(1)
        ).scalar_one_or_none()
        if prior_bar and latest_bar.close and prior_bar.close:
            day_change_pct = (latest_bar.close - prior_bar.close) / prior_bar.close

    return {
        "id": result.id,
        "symbol": result.symbol,
        "name": result.name,
        "asset_class": result.asset_class,
        "exchange": result.exchange,
        "currency": result.currency,
        "description": result.description,
        "last_close": latest_bar.close if latest_bar else None,
        "day_change_pct": day_change_pct,
    }