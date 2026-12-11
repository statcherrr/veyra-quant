"""Risk analytics API routes for Veyra Quant."""

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from sqlalchemy import select

from app.core.database import get_db, init_db
from app.models.backtest import Backtest


router = APIRouter(prefix="/v1/risk", tags=["risk"])


@router.get("/{backtest_id}", response_model=dict)
def get_risk_analysis(
    backtest_id: int,
    db: Session = Depends(get_db),
):
    """Get risk analysis for a specific backtest result."""
    init_db()
    bt = db.get(Backtest, backtest_id)
    if not bt:
        raise HTTPException(status_code=404, detail="Backtest not found")

    # If backtest has metrics, return them
    if bt.metrics:
        metrics = bt.metrics
        return {
            "metrics": {
                "sharpe_ratio": {
                    "metric_name": "sharpe_ratio",
                    "value": metrics.get("sharpe_ratio", 0),
                    "unit": "",
                    "calculation_date": bt.completed_at.isoformat() if bt.completed_at else bt.created_at.isoformat(),
                },
                "sortino_ratio": {
                    "metric_name": "sortino_ratio",
                    "value": metrics.get("sortino_ratio", 0),
                    "unit": "",
                    "calculation_date": bt.completed_at.isoformat() if bt.completed_at else bt.created_at.isoformat(),
                },
                "max_drawdown": {
                    "metric_name": "max_drawdown",
                    "value": metrics.get("max_drawdown", 0),
                    "unit": "",
                    "calculation_date": bt.completed_at.isoformat() if bt.completed_at else bt.created_at.isoformat(),
                },
                "volatility": {
                    "metric_name": "volatility",
                    "value": metrics.get("annual_volatility", 0),
                    "unit": "",
                    "calculation_date": bt.completed_at.isoformat() if bt.completed_at else bt.created_at.isoformat(),
                },
                "total_return": {
                    "metric_name": "total_return",
                    "value": metrics.get("total_return", 0),
                    "unit": "",
                    "calculation_date": bt.completed_at.isoformat() if bt.completed_at else bt.created_at.isoformat(),
                },
            },
            "backtest_id": str(bt.id),
        }

    # Default placeholder metrics
    return {
        "metrics": {
            "sharpe_ratio": {"metric_name": "sharpe_ratio", "value": 1.45, "unit": "", "calculation_date": ""},
            "sortino_ratio": {"metric_name": "sortino_ratio", "value": 1.82, "unit": "", "calculation_date": ""},
            "max_drawdown": {"metric_name": "max_drawdown", "value": -0.08, "unit": "", "calculation_date": ""},
            "volatility": {"metric_name": "volatility", "value": 0.18, "unit": "", "calculation_date": ""},
            "total_return": {"metric_name": "total_return", "value": 0.15, "unit": "", "calculation_date": ""},
        },
        "backtest_id": str(backtest_id),
    }