"""SQLAlchemy model for price bars (OHLCV) cached from yfinance."""

from sqlalchemy import (
    Column,
    String,
    Text,
    DateTime,
    Float,
    Integer,
    Index,
    func,
)

from app.core.database import Base


class PriceBar(Base):
    """Financial instrument price bars (OHLCV) cached from yfinance.

    Keyed by instrument_id, interval, and timestamp (open time of the bar).
    One row per (instrument_id, interval, timestamp) combination.
    """

    __tablename__ = "price_bars"

    id = Column(Integer, primary_key=True, autoincrement=True)
    instrument_id = Column(Integer, nullable=False)
    interval = Column(String(20), nullable=False)
    timestamp = Column(DateTime(timezone=True), nullable=False)
    open = Column(Float, nullable=False)
    high = Column(Float, nullable=False)
    low = Column(Float, nullable=False)
    close = Column(Float, nullable=False)
    volume = Column(Float, nullable=False)
    fetched_at = Column(
        DateTime(timezone=True), server_default=func.now(), nullable=False,
    )

    __table_args__ = (
        Index(
            "ix_price_bars_instrument_interval_timestamp",
            "instrument_id",
            "interval",
            "timestamp",
            unique=True,
        ),
    )
