"""Regime detection API routes for Veyra Quant."""

from typing import List, Optional
from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session
from sqlalchemy import select

from app.core.database import get_db, init_db
from app.models.regime import RegimeLabel, RegimeTransition
from app.schemas.regime import RegimeLabel, RegimeTransitionMatrix


router = APIRouter(prefix="/v1/regimes", tags=["regimes"])


@router.get("/{instrument_id}/history", response_model=List[RegimeLabel])
def get_regime_history(
    instrument_id: int,
    start_date: Optional[str] = Query(None, description="Start date (ISO format)"),
    end_date: Optional[str] = Query(None, description="End date (ISO format)"),
    limit: int = 1000,
    db: Session = Depends(get_db),
):
    """Get historical regime classifications for an instrument."""
    init_db()
    query = select(RegimeLabel).where(RegimeLabel.instrument_id == instrument_id)

    if start_date:
        query = query.where(RegimeLabel.date >= start_date)

    if end_date:
        query = query.where(RegimeLabel.date <= end_date)

    query = query.order_by(RegimeLabel.date.asc()).limit(limit)
    result = db.execute(query)
    labels = result.scalars().all()

    return [
        {
            "id": label.id,
            "instrument_id": label.instrument_id,
            "date": label.date,
            "regime": label.regime,
            "confidence": label.confidence,
            "model": label.model_name,
        }
        for label in labels
    ]


@router.get("/{instrument_id}/transitions", response_model=List[RegimeTransitionMatrix])
def get_regime_transitions(
    instrument_id: int,
    db: Session = Depends(get_db),
):
    """Get regime transition matrix for an instrument."""
    init_db()
    query = select(RegimeTransition).where(RegimeTransition.instrument_id == instrument_id)
    result = db.execute(query)
    transitions = result.scalars().all()

    return [
        {
            "id": t.id,
            "instrument_id": t.instrument_id,
            "from_regime": t.from_regime,
            "to_regime": t.to_regime,
            "count": t.count,
            "probability": t.probability,
        }
        for t in transitions
    ]