"""Pydantic schemas for experiment management."""

from typing import Optional
from pydantic import BaseModel, Field


class ExperimentConfig(BaseModel):
    """Schema for experiment configuration."""
    name: str = Field(..., min_length=1, max_length=200, description="Experiment name")
    description: Optional[str] = Field(None, max_length=500, description="Experiment description")
    strategy_id: Optional[int] = Field(None, description="Associated strategy ID")
    instruments: Optional[list] = Field(default=[], description="List of instrument IDs")
    parameters: Optional[dict] = Field(default={}, description="Experiment parameters")
    backtest_config: Optional[dict] = Field(None, description="Backtest configuration used")


class ExperimentResponse(BaseModel):
    """Schema for experiment API response."""
    id: int
    name: str
    description: Optional[str] = None
    strategy_id: Optional[int] = None
    instrument_id: Optional[int] = None
    parameters: dict = Field(default_factory=dict)
    status: str
    created_at: Optional[str] = None
    completed_at: Optional[str] = None

    class Config:
        from_attributes = True