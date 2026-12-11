"""SQLAlchemy model for backtest execution."""

from sqlalchemy import (
    Index, 
    Column,
    String,
    Text,
    DateTime,
    Float,
    Integer,
    JSON,
    func,
)

from app.core.database import Base


class Backtest(Base):
    """Backtest execution model."""

    __tablename__ = "backtests"

    id = Column(Integer, primary_key=True, autoincrement=True)
    name = Column(String(200), nullable=False, comment="Backtest name")
    strategy_id = Column(Integer, nullable=False, comment="Strategy ID")
    instrument_id = Column(Integer, nullable=False, comment="Instrument ID")
    start_date = Column(String(50), nullable=False, comment="Start date (ISO format)")
    end_date = Column(String(50), nullable=False, comment="End date (ISO format)")
    initial_capital = Column(Float, nullable=False, comment="Starting capital")
    frequency = Column(String(20), nullable=False, default="daily", comment="Data frequency")
    transaction_cost = Column(Float, default=0.0, comment="Transaction cost per trade")
    slippage = Column(Float, default=0.0, comment="Slippage assumption")
    status = Column(String(20), default="pending", comment="Execution status")
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)
    completed_at = Column(DateTime(timezone=True), nullable=True)
    metrics = Column(JSON, nullable=True, default=dict, comment="Performance metrics")
    trades = Column(JSON, nullable=True, default=list, comment="Trade records")
    equity_curve = Column(JSON, nullable=True, default=list, comment="Equity curve data")

    __table_args__ = (
        Index("ix_backtests_strategy", "strategy_id"),
        Index("ix_backtests_instrument", "instrument_id"),
        Index("ix_backtests_status", "status"),
    )