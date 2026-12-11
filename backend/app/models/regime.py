"""SQLAlchemy model for regime detection."""

from sqlalchemy import (
    Index, 
    Column,
    String,
    Float,
    DateTime,
    Integer,
    func,
)

from app.core.database import Base


class RegimeLabel(Base):
    """Regime classification model."""

    __tablename__ = "regime_labels"

    id = Column(Integer, primary_key=True, autoincrement=True)
    instrument_id = Column(Integer, nullable=False)
    date = Column(String(50), nullable=False, comment="Classification date (ISO format)")
    regime = Column(String(50), nullable=False, comment="Regime label (bull, bear, sideways, volatile)")
    confidence = Column(Float, nullable=False, default=1.0, comment="Model confidence (0-1)")
    model_name = Column(String(100), nullable=True, comment="Which model produced this classification")

    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)

    __table_args__ = (
        Index("ix_regime_labels_instrument", "instrument_id"),
        Index("ix_regime_labels_date", "date"),
    )


class RegimeTransition(Base):
    """Regime transition model."""

    __tablename__ = "regime_transitions"

    id = Column(Integer, primary_key=True, autoincrement=True)
    instrument_id = Column(Integer, nullable=False)
    from_regime = Column(String(50), nullable=False, comment="Source regime")
    to_regime = Column(String(50), nullable=False, comment="Target regime")
    count = Column(Integer, default=0, comment="Number of observed transitions")
    probability = Column(Float, default=0.0, comment="Transition probability")

    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)

    __table_args__ = (
        Index("ix_regime_transitions_instrument", "instrument_id"),
        Index("ix_regime_transitions_from_to", "from_regime", "to_regime"),
    )