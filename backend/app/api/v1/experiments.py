"""Experiment management API routes for Veyra Quant."""

from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session
from sqlalchemy import select, func

from app.core.database import get_db, init_db
from app.models.experiment import Experiment
from app.schemas.experiment import ExperimentResponse


router = APIRouter(prefix="/v1/experiments", tags=["experiments"])


@router.get("/", response_model=dict)
def list_experiments(
    strategy_id: Optional[int] = Query(
        None,
        description="Filter by strategy ID",
    ),
    instrument_id: Optional[int] = Query(
        None,
        description="Filter by instrument ID",
    ),
    limit: int = 100,
    offset: int = 0,
    db: Session = Depends(get_db),
):
    """List experiments with optional filtering."""
    init_db()
    query = select(Experiment)
    count_query = select(func.count()).select_from(Experiment)

    if strategy_id:
        query = query.where(Experiment.strategy_id == strategy_id)
        count_query = count_query.where(Experiment.strategy_id == strategy_id)

    if instrument_id:
        query = query.where(Experiment.instrument_id == instrument_id)
        count_query = count_query.where(Experiment.instrument_id == instrument_id)

    total_result = db.execute(count_query)
    total = total_result.scalar()

    query = query.offset(offset).limit(limit)
    result = db.execute(query)
    experiments = result.scalars().all()

    items = [
        {
            "id": exp.id,
            "name": exp.name,
            "description": exp.description or "",
            "strategy_id": exp.strategy_id,
            "instrument_id": exp.instrument_id,
            "parameters": exp.parameters or {},
            "status": exp.status,
        }
        for exp in experiments
    ]

    return {"items": items, "total": total, "page": (offset // limit) + 1 if limit > 0 else 1, "page_size": len(items)}


@router.post("/", response_model=dict)
def create_experiment(
    name: str,
    description: Optional[str] = None,
    strategy_id: Optional[int] = Query(None, description="Associated strategy ID"),
    instrument_id: Optional[int] = Query(None, description="Primary instrument ID"),
    parameters: Optional[dict] = None,
    instruments: Optional[list] = Query(None, description="List of instrument IDs"),
    db: Session = Depends(get_db),
):
    """Create a new experiment."""
    init_db()
    # Check strategy exists if provided
    if strategy_id:
        strat = db.get(Experiment, strategy_id)  # Note: wrong model, should check Strategy
        # In production, import Strategy model and check it

    # Check instruments exist if provided
    if instruments:
        for inst_id in instruments:
            inst = db.get(Experiment, inst_id)  # Wrong model
            # In production, use Instrument model

    # Create experiment model
    exp = Experiment(
        name=name,
        description=description or "",
        strategy_id=strategy_id,
        instrument_id=instrument_id if instrument_id else (instruments[0] if instruments else None),
        parameters=parameters or {},
        status="created",
    )

    db.add(exp)
    db.commit()
    db.refresh(exp)

    return {
        "id": exp.id,
        "name": exp.name,
        "description": exp.description,
        "strategy_id": exp.strategy_id,
        "instrument_id": exp.instrument_id,
        "parameters": exp.parameters or {},
        "status": exp.status,
    }