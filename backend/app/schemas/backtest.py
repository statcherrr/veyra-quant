"""Pydantic schemas for backtesting."""

from typing import Optional
from pydantic import BaseModel, Field


class BacktestConfigCreate(BaseModel):
    """Schema for creating a backtest configuration."""
    strategy_id: int = Field(..., description="Strategy ID")
    instrument_id: int = Field(..., description="Instrument ID")
    start_date: str = Field(..., description="Start date (ISO format)")
    end_date: str = Field(..., description="End date (ISO format)")
    initial_capital: float = Field(..., ge=0, description="Starting capital")
    frequency: str = Field(..., description="Data frequency (daily, hourly, minute)")
    transaction_cost: float = Field(default=0.0, ge=0, description="Transaction cost per trade")
    slippage: float = Field(default=0.0, ge=0, description="Slippage assumption")


class BacktestConfigResponse(BaseModel):
    """Schema for backtest configuration response."""
    id: int
    name: str
    strategy_id: int
    instrument_id: int
    start_date: str
    end_date: str
    initial_capital: float
    frequency: str
    transaction_cost: float
    slippage: float
    status: str

    class Config:
        from_attributes = True


class TradeRecord(BaseModel):
    """Schema for a trade record."""
    trade_id: str = Field(..., description="Unique trade identifier")
    symbol: str = Field(..., description="Instrument symbol")
    side: str = Field(..., description="Order side (long/short)")
    entry_price: float = Field(..., description="Entry price")
    exit_price: float = Field(..., description="Exit price")
    quantity: float = Field(..., description="Position size")
    entry_time: str = Field(..., description="Entry timestamp")
    exit_time: Optional[str] = Field(None, description="Exit timestamp")
    pnl: float = Field(..., description="Profit and loss")
    pnl_percent: float = Field(..., description="Profit and loss percentage")
    commission: float = Field(default=0.0, description="Commission paid")
    slippage: float = Field(default=0.0, description="Slippage incurred")