"""SQLAlchemy model for experiments."""

from sqlalchemy import (
    Index, 
    Column,
    String,
    Text,
    DateTime,
    JSON,
    Integer,
    func,
)

from app.core.database import Base


class Experiment(Base):
    """Experiment model."""

    __tablename__ = "experiments"

    id = Column(Integer, primary_key=True, autoincrement=True)
    name = Column(String(200), nullable=False, comment="Experiment name")
    description = Column(Text, nullable=True, comment="Optional description")
    strategy_id = Column(Integer, nullable=True, comment="Associated strategy ID")
    instrument_id = Column(Integer, nullable=True, comment="Primary instrument ID")
    parameters = Column(JSON, nullable=False, default=dict, comment="Experiment parameters")
    instruments = Column(JSON, nullable=True, default=list, comment="List of instrument IDs")
    backtest_config = Column(JSON, nullable=True, default=dict, comment="Backtest configuration")
    status = Column(String(20), default="created", comment="Experiment status")
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)
    completed_at = Column(DateTime(timezone=True), nullable=True)

    __table_args__ = (
        Index("ix_experiments_strategy", "strategy_id"),
        Index("ix_experiments_instrument", "instrument_id"),
    )