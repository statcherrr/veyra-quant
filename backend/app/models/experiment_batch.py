"""A saved batch of backtests (variants) run on one instrument and window."""
from sqlalchemy import JSON, Column, DateTime, Integer, String, func

from app.core.database import Base


class ExperimentBatch(Base):
    __tablename__ = "experiment_batches"

    id = Column(Integer, primary_key=True, autoincrement=True)
    name = Column(String(120), nullable=False)
    instrument_id = Column(Integer, nullable=False)
    interval = Column(String(10), nullable=False)
    start_date = Column(String(20), nullable=False)
    end_date = Column(String(20), nullable=False)
    settings = Column(JSON, nullable=True)
    variants = Column(JSON, nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)
