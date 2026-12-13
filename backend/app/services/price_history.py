"""Price history: range-aware SQLite cache in front of yfinance (daily and longer bars)."""
from __future__ import annotations

import logging
import math
from datetime import datetime, timedelta, timezone

import yfinance as yf
from fastapi import HTTPException
from sqlalchemy import delete, func, select
from sqlalchemy.orm import Session

from app.models.instrument import Instrument
from app.models.price_bar import PriceBar

log = logging.getLogger(__name__)

RANGE_DAYS: dict[str, int | None] = {
    "1mo": 30, "3mo": 90, "6mo": 180, "1y": 365, "5y": 1825, "max": None,
}
# Newest cached bar may be at most this old before we refetch.
MAX_STALE_DAYS = {"1d": 5, "1wk": 10, "1mo": 40}
# Oldest cached bar must start within this slack of the requested cutoff.
COVER_SLACK_DAYS = {"1d": 6, "1wk": 14, "1mo": 45}
# For "max" we cannot know the true start, so require the cache to reach back this far.
MAX_COVER_DAYS = 1900


def _utcnow() -> datetime:
    return datetime.now(timezone.utc).replace(tzinfo=None)


def _iso(dt: datetime) -> str:
    return dt.strftime("%Y-%m-%dT%H:%M:%SZ")


def _num(v) -> float | None:
    try:
        f = float(v)
    except (TypeError, ValueError):
        return None
    return f if math.isfinite(f) else None


def _format(rows) -> list[dict]:
    return [
        {
            "t": _iso(r.timestamp),
            "open": r.open,
            "high": r.high,
            "low": r.low,
            "close": r.close,
            "volume": r.volume,
        }
        for r in rows
    ]


def get_bars(db: Session, inst: Instrument, interval: str, range_str: str):
    """Return (bars, meta). Never invents data: empty results are 404, provider failures are 502."""
    if interval not in MAX_STALE_DAYS:
        raise HTTPException(
            status_code=422,
            detail=f"Unsupported interval '{interval}'. Use one of: {', '.join(MAX_STALE_DAYS)}",
        )
    if range_str not in RANGE_DAYS:
        raise HTTPException(
            status_code=422,
            detail=f"Unsupported range '{range_str}'. Use one of: {', '.join(RANGE_DAYS)}",
        )

    now = _utcnow()
    days = RANGE_DAYS[range_str]
    cutoff = now - timedelta(days=days) if days else None

    scope = (PriceBar.instrument_id == inst.id, PriceBar.interval == interval)
    oldest, newest = db.execute(
        select(func.min(PriceBar.timestamp), func.max(PriceBar.timestamp)).where(*scope)
    ).one()

    if oldest is not None and newest is not None:
        fresh = (now - newest) <= timedelta(days=MAX_STALE_DAYS[interval])
        if cutoff is None:
            covers = oldest <= now - timedelta(days=MAX_COVER_DAYS)
        else:
            covers = oldest <= cutoff + timedelta(days=COVER_SLACK_DAYS[interval])
        if fresh and covers:
            query = select(PriceBar).where(*scope)
            if cutoff is not None:
                query = query.where(PriceBar.timestamp >= cutoff)
            cached = db.execute(query.order_by(PriceBar.timestamp)).scalars().all()
            if cached:
                stamp = cached[-1].fetched_at
                meta = {
                    "symbol": inst.symbol,
                    "interval": interval,
                    "range": range_str,
                    "source": "cache",
                    "fetched_at": _iso(stamp) if stamp else None,
                    "bar_count": len(cached),
                }
                return _format(cached), meta

    # Cache missing, stale, or does not cover the range: fetch from the provider.
    try:
        hist = yf.Ticker(inst.symbol).history(
            period=range_str, interval=interval, auto_adjust=True
        )
    except Exception as exc:  # network, rate limit, provider change
        log.exception("yfinance failed for %s", inst.symbol)
        raise HTTPException(
            status_code=502, detail=f"Data provider error for {inst.symbol}: {exc}"
        ) from exc

    if hist is None or hist.empty:
        raise HTTPException(
            status_code=404, detail=f"No data returned for {inst.symbol} ({interval}, {range_str})"
        )

    rows: dict[datetime, tuple[float, float, float, float, int]] = {}
    for ts, row in hist.iterrows():
        o, h, l, c = (_num(row.get(k)) for k in ("Open", "High", "Low", "Close"))
        if o is None or h is None or l is None or c is None:
            continue  # skip incomplete bars instead of storing fake zeros
        vol = _num(row.get("Volume")) or 0.0
        # Daily and longer bars: keep the exchange-local calendar date, midnight UTC.
        rows[datetime(ts.year, ts.month, ts.day)] = (o, h, l, c, int(vol))

    if not rows:
        raise HTTPException(
            status_code=404, detail=f"Only incomplete bars returned for {inst.symbol}"
        )

    ordered = sorted(rows.items())
    fetched_at = now
    try:
        db.execute(delete(PriceBar).where(*scope))
        db.add_all(
            [
                PriceBar(
                    instrument_id=inst.id,
                    interval=interval,
                    timestamp=dt,
                    open=o,
                    high=h,
                    low=l,
                    close=c,
                    volume=v,
                    fetched_at=fetched_at,
                )
                for dt, (o, h, l, c, v) in ordered
            ]
        )
        db.commit()
    except Exception:
        db.rollback()
        log.exception("Could not cache price bars for %s", inst.symbol)

    bars = [
        {"t": _iso(dt), "open": o, "high": h, "low": l, "close": c, "volume": v}
        for dt, (o, h, l, c, v) in ordered
    ]
    meta = {
        "symbol": inst.symbol,
        "interval": interval,
        "range": range_str,
        "source": "yfinance",
        "fetched_at": _iso(fetched_at),
        "bar_count": len(bars),
    }
    return bars, meta
