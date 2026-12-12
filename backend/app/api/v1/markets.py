"""Market data API routes for Veyra Quant."""

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session
from sqlalchemy import select, func
from typing import List, Optional, Dict

from app.core.database import get_db
from app.models.instrument import Instrument
from app.models.price_bar import PriceBar

router = APIRouter(prefix="/v1/markets", tags=["markets"])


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

    # Get the latest cached price bars for each instrument to compute last_close and day_change_pct
    from app.models import PriceBar
    from datetime import datetime, timedelta

    # Determine lookback period based on what's available
    # For daily data, look back 1 trading day; for others, use a reasonable window
    now = datetime.utcnow()
    day_ago = (now - timedelta(days=1)).isoformat()

    bar_query = select(PriceBar).where(PriceBar.instrument_id.in_([inst.id for inst in instruments]))
    if instruments:
        # Get the most recent bar per instrument for the given interval
        # We'll fetch and compute in Python for simplicity
        bar_result = db.execute(bar_query)
        bars = bar_result.scalars().all()
    else:
        bars = []

    # Build a map of instrument_id -> latest bar
    latest_bars: Dict[int, any] = {}
    for bar in bars:
        ib = bar.instrument_id
        if ib not in latest_bars:
            latest_bars[ib] = bar

    items = []
    for inst in instruments:
        latest_bar = latest_bars.get(inst.id)
        if latest_bar:
            # Compute day_change_pct: (last_close - prev_close) / prev_close
            # Since we only have the latest bar, we'll set last_close and mark day_change_pct as null
            # unless we have two consecutive bars
            last_close = latest_bar.close
            day_change_pct = None  # Would need prior bar to compute
            # For now, we'll include last_close and set day_change_pct to null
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
        # Look for the prior bar to compute change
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


@router.get("/{symbol}/history", response_model=dict)
def get_instrument_history(
    symbol: str,
    interval: str = Query("1d", description="Time interval: 1d, 1wk, 1mo, 1h"),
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
    valid_intervals = ["1d", "1wk", "1mo", "1h"]
    if interval not in valid_intervals:
        raise HTTPException(
            status_code=422,
            detail=f"Invalid interval. Must be one of: {', '.join(valid_intervals)}"
        )

    # Validate range
    valid_ranges = ["1mo", "3mo", "6mo", "1y", "5y", "max"]
    if range not in valid_ranges:
        raise HTTPException(
            status_code=422,
            detail=f"Invalid range. Must be one of: {', '.join(valid_ranges)}"
        )

    # Special case: 1h interval only works with certain ranges
    if interval == "1h" and range not in ["1d", "5y", "max"]:
        raise HTTPException(
            status_code=422,
            detail="1h interval only supported with 1d, 5y, or max ranges due to yfinance limits"
        )

    from app.models.price_bar import PriceBar
    cached_bars = db.execute(
        select(PriceBar)
        .where(PriceBar.instrument_id == inst.id, PriceBar.interval == interval)
        .order_by(PriceBar.timestamp)
    ).scalars().all()

    if cached_bars:
        # Return cached data
        bars = sorted(cached_bars, key=lambda b: b.timestamp)
        meta = {
            "symbol": symbol,
            "interval": interval,
            "range": range,
            "source": "cached",
            "fetched_at": bars[-1].fetched_at.isoformat() if bars else None,
            "bar_count": len(bars),
        }
        # Format bars
        formatted_bars = [
            {
                "t": bar.timestamp.isoformat(),
                "open": bar.open,
                "high": bar.high,
                "low": bar.low,
                "close": bar.close,
                "volume": bar.volume,
            }
            for bar in bars
        ]
        return {"bars": formatted_bars, "meta": meta}

    # Fetch from yfinance
    try:
        # Map interval to yfinance period
        yf_interval = interval
        yf_range = range

        # yfinance doesn't support 1h with all ranges
        if yf_interval == "1h" and yf_range in ["1mo", "3mo", "6mo"]:
            yf_interval = "1d"
            yf_range = "1y"  # fallback

        ticker = yf.Ticker(symbol)
        hist = ticker.history(period=yf_range, interval=yf_interval, auto_adjust=True)

        if hist.empty:
            raise HTTPException(status_code=404, detail=f"No data found for symbol {symbol}")

        # Reset index to get timestamp column
        hist = hist.reset_index()
        # Rename the date column to 'date' for consistency
        if 'Date' in hist.columns:
            hist = hist.rename(columns={'Date': 'date'})
        if 'Datetime' in hist.columns:
            hist = hist.rename(columns={'Datetime': 'date'})

        # Ensure we have the required columns
        required_cols = ['date', 'Open', 'High', 'Low', 'Close', 'Volume']
        for col in required_cols:
            if col not in hist.columns:
                raise HTTPException(
                    status_code=502,
                    detail=f"Missing required column '{col}' in yfinance data for {symbol}"
                )

        # Convert to our format
        bars = []
        for _, row in hist.iterrows():
            ts = row['date']
            if hasattr(ts, 'timestamp'):
                ts = ts.timestamp()
            bars.append({
                "t": ts,
                "open": float(row['Open']),
                "high": float(row['High']),
                "low": float(row['Low']),
                "close": float(row['Close']),
                "volume": float(row['Volume']),
            })

        meta = {
            "symbol": symbol,
            "interval": interval,
            "range": range,
            "source": "yfinance",
            "fetched_at": datetime.utcnow().isoformat(),
            "bar_count": len(bars),
        }

        # Cache the fetched bars in SQLite
        session = SessionLocal(bind=engine)
        try:
            # Clear any existing cached bars for this instrument/interval
            from sqlalchemy import delete as sa_delete
            session.execute(sa_delete(PriceBar).where(
                PriceBar.instrument_id == inst.id,
                PriceBar.interval == interval
            ))

            # Insert new bars
            for bar in bars:
                # Convert timestamp back to datetime
                bar_dt = datetime.fromtimestamp(bar["t"]) if isinstance(bar["t"], (int, float)) else bar["t"]
                price_bar = PriceBar(
                    instrument_id=inst.id,
                    interval=interval,
                    timestamp=bar_dt,
                    open=bar["open"],
                    high=bar["high"],
                    low=bar["low"],
                    close=bar["close"],
                    volume=bar["volume"],
                )
                session.add(price_bar)
            session.commit()
        except Exception as e:
            session.rollback()
            # Don't fail the request just because caching failed
            print(f"Warning: Failed to cache bars: {e}")
        finally:
            session.close()

        return {"bars": bars, "meta": meta}

    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=502, detail=f"yfinance error: {str(e)}")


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
    valid_intervals = ["1d", "1wk", "1mo", "1h"]
    if interval not in valid_intervals:
        raise HTTPException(
            status_code=422,
            detail=f"Invalid interval. Must be one of: {', '.join(valid_intervals)}"
        )

    # Validate range
    valid_ranges = ["1mo", "3mo", "6mo", "1y", "5y", "max"]
    if range not in valid_ranges:
        raise HTTPException(
            status_code=422,
            detail=f"Invalid range. Must be one of: {', '.join(valid_ranges)}"
        )

    # Check cache first
    cache_interval_days = 1 if interval == "1d" else 7
    cache_cutoff = (datetime.utcnow() - timedelta(days=cache_interval_days))

    # Try to get cached data first
    stmt = select(PriceBar).where(
        PriceBar.instrument_id == inst.id,
        PriceBar.interval == interval,
        PriceBar.timestamp >= cache_cutoff
    )

    cached_bars = db.execute(stmt).scalars().all()

    if cached_bars:
        # Use cached data
        bars_data = sorted(cached_bars, key=lambda b: b.timestamp)
    else:
        # Fetch from yfinance
        try:
            yf_interval = interval
            yf_range = range

            if yf_interval == "1h" and yf_range in ["1mo", "3mo", "6mo"]:
                yf_interval = "1d"
                yf_range = "1y"

            ticker = yf.Ticker(symbol)
            hist = ticker.history(period=yf_range, interval=yf_interval, auto_adjust=True)

            if hist.empty:
                raise HTTPException(status_code=404, detail=f"No data found for symbol {symbol}")

            hist = hist.reset_index()
            if 'Date' in hist.columns:
                hist = hist.rename(columns={'Date': 'date'})
            if 'Datetime' in hist.columns:
                hist = hist.rename(columns={'Datetime': 'date'})

            # Required columns
            required_cols = ['date', 'Open', 'High', 'Low', 'Close', 'Volume']
            for col in required_cols:
                if col not in hist.columns:
                    raise HTTPException(
                        status_code=502,
                        detail=f"Missing required column '{col}' in yfinance data for {symbol}"
                    )

            bars_data = []
            for _, row in hist.iterrows():
                ts = row['date']
                if hasattr(ts, 'timestamp'):
                    ts = ts.timestamp()
                bars_data.append({
                    "t": ts,
                    "open": float(row['Open']),
                    "high": float(row['High']),
                    "low": float(row['Low']),
                    "close": float(row['Close']),
                    "volume": float(row['Volume']),
                })

            # Cache the fetched bars
            session = SessionLocal(bind=engine)
            try:
                from sqlalchemy import delete as sa_delete
                session.execute(sa_delete(PriceBar).where(
                    PriceBar.instrument_id == inst.id,
                    PriceBar.interval == interval
                ))
                for bar in bars_data:
                    bar_dt = datetime.fromtimestamp(bar["t"]) if isinstance(bar["t"], (int, float)) else bar["t"]
                    price_bar = PriceBar(
                        instrument_id=inst.id,
                        interval=interval,
                        timestamp=bar_dt,
                        open=bar["open"],
                        high=bar["high"],
                        low=bar["low"],
                        close=bar["close"],
                        volume=bar["volume"],
                    )
                    session.add(price_bar)
                session.commit()
            except Exception:
                session.rollback()
            finally:
                session.close()
        except HTTPException:
            raise
        except Exception as e:
            raise HTTPException(status_code=502, detail=f"yfinance error: {str(e)}")

    if not bars_data:
        raise HTTPException(status_code=404, detail=f"No price data available for {symbol}")

    # Convert to pandas Series for indicator calculation
    close_series = pd.Series(
        [bar["close"] for bar in bars_data],
        index=pd.to_datetime([bar["t"] for bar in bars_data])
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
        # Align with bar timestamps, null for warm-up period
        sma_dict = {}
        for i, bar in enumerate(bars_data):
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
        for i, bar in enumerate(bars_data):
            if i >= len(ema_values) or pd.isna(ema_values[i]):
                ema_dict[bar["t"]] = None
            else:
                ema_dict[bar["t"]] = float(ema_values[i])
        ema_results[f"ema_{period}"] = ema_dict

    # Calculate RSI
    rsi_values = indicators.rsi(close_series, window=rsi_period).tolist()
    rsi_dict = {}
    for i, bar in enumerate(bars_data):
        if i >= len(rsi_values) or pd.isna(rsi_values[i]):
            rsi_dict[bar["t"]] = None
        else:
            rsi_dict[bar["t"]] = float(rsi_values[i])
    rsi_results = {"rsi_" + str(rsi_period): rsi_dict}

    # Calculate Bollinger Bands
    bb_results = {}
    for std in bb_num_stds:
        bb_values = indicators.bb(close_series, window=20, num_std=std)
        bb_dict = {}
        for i, bar in enumerate(bars_data):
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

    # Calculate MACD if requested (not a query param but useful)
    macd_results = indicators.macd(close_series).copy()
    macd_formatted = {}
    for key in ["macd", "signal", "histogram"]:
        macd_formatted[key] = macd_results[key].tolist()

    # Format response
    result = {
        "symbol": symbol,
        "interval": interval,
        "range": range,
        "bars_count": len(bars_data),
        "sma": sma_results,
        "ema": ema_results,
        "rsi": rsi_results,
        "bb": bb_results,
        "macd": macd_formatted,
    }

    return result