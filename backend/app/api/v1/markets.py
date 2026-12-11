"""Market data API routes for Veyra Quant."""

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session
from sqlalchemy import select, func
from typing import List, Optional

from app.core.database import get_db
from app.models.instrument import Instrument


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

    items = [
        {
            "id": inst.id,
            "symbol": inst.symbol,
            "name": inst.name,
            "asset_class": inst.asset_class,
            "exchange": inst.exchange,
            "currency": inst.currency,
            "description": inst.description,
        }
        for inst in instruments
    ]

    return {"items": items, "total": total, "page": (offset // limit) + 1 if limit > 0 else 1, "page_size": len(items)}


@router.get("/{instrument_id}", response_model=dict)
def get_instrument(
    instrument_id: int,
    db: Session = Depends(get_db),
):
    """Get a specific instrument by ID."""
    result = db.get(Instrument, instrument_id)
    if not result:
        raise HTTPException(status_code=404, detail="Instrument not found")

    return {
        "id": result.id,
        "symbol": result.symbol,
        "name": result.name,
        "asset_class": result.asset_class,
        "exchange": result.exchange,
        "currency": result.currency,
        "description": result.description,
    }