"""SQLAlchemy model for strategy configurations."""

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


class Strategy(Base):
    """Strategy configuration model."""

    __tablename__ = "strategies"

    id = Column(Integer, primary_key=True, autoincrement=True)
    name = Column(String(200), nullable=False, comment="Strategy name")
    description = Column(Text, nullable=True, comment="Optional description")
    strategy_type = Column(String(50), nullable=False, comment="Strategy type")
    parameters = Column(JSON, nullable=False, default=dict, comment="Strategy parameters")
    instrument_id = Column(Integer, nullable=True, comment="Associated instrument ID")
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)
    updated_at = Column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now(), nullable=False)

    __table_args__ = (
        Index("ix_strategies_type", "strategy_type"),
        Index("ix_strategies_instrument", "instrument_id"),
    )