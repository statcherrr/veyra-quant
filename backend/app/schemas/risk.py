"""Pydantic schemas for risk analytics."""

from typing import Optional
from pydantic import BaseModel, Field


class MetricResult(BaseModel):
    """Schema for a single risk metric result."""
    metric_name: str = Field(..., description="Name of the risk metric")
    value: float = Field(..., description="Metric value")
    unit: Optional[str] = Field(None, description="Unit of measurement (e.g., %, annualized)")
    confidence_interval: Optional[dict] = Field(None, description="Confidence interval {lower, upper}")
    calculation_date: str = Field(..., description="Date when metric was calculated")


class RiskAnalysisResponse(BaseModel):
    """Schema for risk analysis response."""
    metrics: dict = Field(default_factory=dict, description="Risk metrics")
    risk_free_rate: float = Field(default=0.02, description="Risk-free rate used in calculations")
    analysis_date: str = Field(..., description="Date when analysis was performed")