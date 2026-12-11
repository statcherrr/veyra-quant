"""SQLAlchemy model for financial instruments."""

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


class Instrument(Base):
    """Financial instrument model representing a tradable asset."""

    __tablename__ = "instruments"

    id = Column(Integer, primary_key=True, autoincrement=True)
    symbol = Column(String(20), nullable=False, unique=True, index=True)
    name = Column(String(200), nullable=False)
    asset_class = Column(String(50), nullable=False, default="equity")
    exchange = Column(String(100), nullable=True)
    currency = Column(String(10), nullable=False, default="USD")
    description = Column(Text, nullable=True)

    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)
    updated_at = Column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now(), nullable=False)

    __table_args__ = (
        Index("ix_instruments_asset_class", "asset_class"),
        Index("ix_instruments_symbol", "symbol", unique=True),
    )