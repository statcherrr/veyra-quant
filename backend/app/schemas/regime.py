"""Pydantic schemas for regime detection."""

from typing import Optional
from pydantic import BaseModel, Field


class RegimeLabel(BaseModel):
    """Schema for a single regime label."""
    id: int
    instrument_id: int
    date: str = Field(..., description="Date of regime classification (ISO format)")
    regime: str = Field(..., description="Regime label (bull, bear, sideways, volatile)")
    confidence: float = Field(..., ge=0, le=1, description="Model confidence (0-1)")
    model: Optional[str] = Field(None, description="Which model produced this classification")


class RegimeTransitionMatrix(BaseModel):
    """Schema for regime transition probability matrix."""
    id: int
    instrument_id: int
    from_regime: str = Field(..., description="Source regime")
    to_regime: str = Field(..., description="Target regime")
    count: int = Field(..., description="Number of transitions observed")
    probability: float = Field(..., ge=0, le=1, description="Transition probability")