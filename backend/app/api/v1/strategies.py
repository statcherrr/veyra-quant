"""Strategy API routes for Veyra Quant."""

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session
from sqlalchemy import select, func
from typing import List, Optional

from app.core.database import get_db, init_db
from app.models.instrument import Instrument
from app.models.strategy import Strategy


router = APIRouter(prefix="/v1/strategies", tags=["strategies"])


@router.get("/", response_model=List[dict])
def list_strategies(
    instrument_id: Optional[int] = Query(
        None,
        description="Filter by associated instrument ID",
    ),
    strategy_type: Optional[str] = Query(
        None,
        description="Filter by strategy type",
    ),
    limit: int = 100,
    offset: int = 0,
    db: Session = Depends(get_db),
):
    """List strategy configurations with optional filtering."""
    init_db()
    query = select(Strategy)
    count_query = select(func.count()).select_from(Strategy)

    if instrument_id:
        query = query.where(Strategy.instrument_id == instrument_id)
        count_query = count_query.where(Strategy.instrument_id == instrument_id)

    if strategy_type:
        query = query.where(Strategy.strategy_type == strategy_type)
        count_query = count_query.where(Strategy.strategy_type == strategy_type)

    total_result = db.execute(count_query)
    total = total_result.scalar()

    query = query.offset(offset).limit(limit)
    result = db.execute(query)
    strategies = result.scalars().all()

    items = [
        {
            "id": strat.id,
            "name": strat.name,
            "description": strat.description or "",
            "strategy_type": strat.strategy_type,
            "parameters": strat.parameters or {},
            "instrument_id": strat.instrument_id,
        }
        for strat in strategies
    ]

    return items


@router.post("/", response_model=dict)
def create_strategy(
    name: str,
    strategy_type: str,
    parameters: Optional[dict] = None,
    instrument_id: Optional[int] = Query(None, description="Associated instrument ID"),
    db: Session = Depends(get_db),
):
    """Create a new strategy configuration."""
    init_db()
    # Check instrument exists if provided
    if instrument_id:
        inst_result = db.get(Instrument, instrument_id)
        if not inst_result:
            raise HTTPException(status_code=404, detail="Associated instrument not found")

    # Create strategy model
    strat = Strategy(
        name=name,
        description=f"{name} strategy",
        strategy_type=strategy_type,
        parameters=parameters or {},
        instrument_id=instrument_id,
    )

    db.add(strat)
    db.commit()
    db.refresh(strat)

    return {
        "id": strat.id,
        "name": strat.name,
        "description": strat.description or "",
        "strategy_type": strat.strategy_type,
        "parameters": strat.parameters or {},
        "instrument_id": strat.instrument_id,
    }


@router.get("/{strategy_id}", response_model=dict)
def get_strategy(
    strategy_id: int,
    db: Session = Depends(get_db),
):
    """Get a specific strategy configuration."""
    init_db()
    result = db.get(Strategy, strategy_id)
    if not result:
        raise HTTPException(status_code=404, detail="Strategy not found")

    return {
        "id": result.id,
        "name": result.name,
        "description": result.description or "",
        "strategy_type": result.strategy_type,
        "parameters": result.parameters or {},
        "instrument_id": result.instrument_id,
    }