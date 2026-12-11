"""Strategy registry and baseline implementations for Veyra Quant.

Provides an extensible strategy registry with baseline strategy implementations.
Every selectable strategy has an actual implementation, defined parameters,
and documented semantics.
"""

import numpy as np
import pandas as pd
from typing import Union, Optional, Dict, Any, List
import logging
from datetime import datetime

from quant_engine.indicators.indicators import TechnicalIndicators

logger = logging.getLogger(__name__)


class StrategyResult:
    """Container for strategy signal/output results."""
    
    def __init__(
        self,
        signal: Union[int, str] = "neutral",
        signal_strength: float = 0.0,
        entry_price: Optional[float] = None,
        exit_price: Optional[float] = None,
        position_size: float = 0.0,
        timestamp: Optional[datetime] = None,
        metadata: Optional[Dict[str, Any]] = None,
    ):
        self.signal = signal
        self.signal_strength = signal_strength
        self.entry_price = entry_price
        self.exit_price = exit_price
        self.position_size = position_size
        self.timestamp = timestamp or datetime.utcnow()
        self.metadata = metadata or {}


# Strategy registry - maps strategy names to implementation functions
STRATEGY_REGISTRY: Dict[str, callable] = {}


def register_strategy(name: str):
    """Decorator to register a strategy in the global registry."""
    def decorator(func):
        STRATEGY_REGISTRY[name] = func
        logger.info(f"Strategy '{name}' registered")
        return func
    return decorator


def get_strategy(name: str) -> callable:
    """Get a registered strategy implementation by name."""
    if name not in STRATEGY_REGISTRY:
        raise ValueError(f"Strategy '{name}' not found in registry. Available: {list(STRATEGY_REGISTRY.keys())}")
    return STRATEGY_REGISTRY[name]


# ============================================================
# Baseline Strategy Implementations
# ============================================================

@register_strategy("ma_crossover")
def ma_crossover_strategy(
    data: pd.DataFrame,
    short_window: int = 10,
    long_window: int = 30,
) -> StrategyResult:
    """Moving Average Crossover Strategy.
    
    Generates buy signals when short-term MA crosses above long-term MA,
    and sell signals when it crosses below.
    
    Parameters
    ----------
    data : pd.DataFrame
        DataFrame with 'close' price column and a 'date' column
    short_window : int
        Short moving average window (default: 10)
    long_window : int
        Long moving average window (default: 30)
        
    Returns
    -------
    StrategyResult
        Object containing signal, entry price, and metadata
    """
    if "close" not in data.columns:
        raise ValueError("Data must contain 'close' column")
    
    close = data["close"]
    dates = data.get("date", pd.RangeIndex(len(data)))
    
    # Calculate SMAs
    short_sma = TechnicalIndicators.sma(close, short_window)
    long_sma = TechnicalIndicators.sma(close, long_window)
    
    # Align series (drop NaN from rolling)
    min_len = min(len(short_sma), len(long_sma))
    short_sma = short_sma.iloc[-min_len:]
    long_sma = long_sma.iloc[-min_len:]
    
    # Get the latest values
    latest_short = short_sma.iloc[-1]
    latest_long = long_sma.iloc[-1]
    latest_close = close.iloc[-1]
    latest_date = dates.iloc[-1] if len(dates) > 0 else None
    
    # Generate signal
    if latest_short > latest_long:
        signal = "long"
        signal_strength = (latest_short - latest_long) / latest_long
    elif latest_short < latest_long:
        signal = "short" if False else "flat"  # No shorting in baseline
        signal_strength = (latest_long - latest_short) / latest_long
    else:
        signal = "neutral"
        signal_strength = 0.0
    
    metadata = {
        "short_window": short_window,
        "long_window": long_window,
        "short_sma": float(latest_short),
        "long_sma": float(latest_long),
        "close": float(latest_close),
    }
    
    return StrategyResult(
        signal=signal,
        signal_strength=abs(signal_strength),
        entry_price=latest_close,
        timestamp=latest_date,
        metadata=metadata,
    )


@register_strategy("momentum")
def momentum_strategy(
    data: pd.DataFrame,
    lookback: int = 20,
) -> StrategyResult:
    """Momentum Strategy.
    
    Generates buy signals when price momentum is positive over the lookback period,
    and flat/neutral signals when momentum is negative.
    
    Parameters
    ----------
    data : pd.DataFrame
        DataFrame with 'close' price column and a 'date' column
    lookback : int
        Lookback period for momentum calculation (default: 20)
        
    Returns
    -------
    StrategyResult
        Object containing signal and metadata
    """
    if "close" not in data.columns:
        raise ValueError("Data must contain 'close' column")
    
    close = data["close"]
    dates = data.get("date", pd.RangeIndex(len(data)))
    
    # Calculate momentum: percent change over lookback period
    momentum = (close.iloc[-1] / close.iloc[-(lookback + 1)]) - 1
    
    # Get latest close and date
    latest_close = close.iloc[-1]
    latest_date = dates.iloc[-1] if len(dates) > 0 else None
    
    # Generate signal based on momentum threshold
    # Positive momentum -> long, negative -> flat
    if momentum > 0:
        signal = "long"
        signal_strength = min(momentum, 1.0)
    elif momentum < -0.05:  # Strong negative momentum
        signal = "flat"
        signal_strength = abs(momentum)
    else:
        # Weak momentum - neutral
        signal = "neutral"
        signal_strength = 0.0
    
    metadata = {
        "lookback": lookback,
        "momentum": float(momentum),
        "close": float(latest_close),
    }
    
    return StrategyResult(
        signal=signal,
        signal_strength=signal_strength,
        entry_price=latest_close,
        timestamp=latest_date,
        metadata=metadata,
    )


@register_strategy("mean_reversion")
def mean_reversion_strategy(
    data: pd.DataFrame,
    window: int = 20,
    num_std: float = 2.0,
    threshold: float = 0.5,
) -> StrategyResult:
    """Mean Reversion Strategy using Bollinger Bands.
    
    Generates buy signals when price is below lower band (oversold),
    and sell signals when price is above upper band (overbought).
    
    Parameters
    ----------
    data : pd.DataFrame
        DataFrame with 'close', 'high', 'low' columns and a 'date' column
    window : int
        Lookback period for Bollinger Bands (default: 20)
    num_std : float
        Number of standard deviations for bands (default: 2.0)
    threshold : float
        Confidence threshold (0-1, default: 0.5)
        
    Returns
    -------
    StrategyResult
        Object containing signal and metadata
    """
    if "close" not in data.columns:
        raise ValueError("Data must contain 'close' column")
    
    close = data["close"]
    high = data.get("high", close)
    low = data.get("low", close)
    dates = data.get("date", pd.RangeIndex(len(data)))
    
    # Calculate Bollinger Bands
    bb = TechnicalIndicators.bb(close, window, num_std)
    latest_lower = bb["lower"].iloc[-1]
    latest_upper = bb["upper"].iloc[-1]
    latest_middle = bb["middle"].iloc[-1]
    latest_close = close.iloc[-1]
    latest_date = dates.iloc[-1] if len(dates) > 0 else None
    
    # Calculate width and position within bands
    band_width = latest_upper - latest_lower
    position = (latest_close - latest_lower) / band_width if band_width != 0 else 0.5
    
    # Generate signal
    if position < (1 - threshold) / 2:  # Below lower band
        signal = "long"
        signal_strength = ((1 - threshold) / 2 - position) / ((1 - threshold) / 2)
    elif position > threshold / 2:  # Above upper band
        signal = "flat"  # No shorting
        signal_strength = (position - threshold / 2) / (1 - threshold / 2)
    else:
        # Within bands - mean revert to middle
        signal = "neutral"
        signal_strength = abs(position - 0.5) * 2
    
    metadata = {
        "window": window,
        "num_std": num_std,
        "lower_band": float(latest_lower),
        "upper_band": float(latest_upper),
        "middle_band": float(latest_middle),
        "close": float(latest_close),
        "position_within_bands": float(position),
    }
    
    return StrategyResult(
        signal=signal,
        signal_strength=signal_strength,
        entry_price=latest_close,
        timestamp=latest_date,
        metadata=metadata,
    )


@register_strategy("rsi")
def rsi_strategy(
    data: pd.DataFrame,
    period: int = 14,
    oversold: int = 30,
    overbought: int = 70,
) -> StrategyResult:
    """RSI-Based Strategy.
    
    Generates buy signals when RSI falls below oversold threshold
    (indicating oversold conditions), and sell signals when RSI rises
    above overbought threshold (indicating overbought conditions).
    
    Parameters
    ----------
    data : pd.DataFrame
        DataFrame with 'close' price column and a 'date' column
    period : int
        RSI lookback period (default: 14)
    oversold : int
        Oversold threshold (default: 30)
    overbought : int
        Overbought threshold (default: 70)
        
    Returns
    -------
    StrategyResult
        Object containing signal and metadata
    """
    if "close" not in data.columns:
        raise ValueError("Data must contain 'close' column")
    
    close = data["close"]
    dates = data.get("date", pd.RangeIndex(len(data)))
    
    # Calculate RSI
    rsi = TechnicalIndicators.rsi(close, period)
    latest_rsi = rsi.iloc[-1]
    latest_close = close.iloc[-1]
    latest_date = dates.iloc[-1] if len(dates) > 0 else None
    
    # Generate signal based on RSI levels
    if latest_rsi < oversold:
        # Oversold - buy signal
        signal = "long"
        # Strength increases as RSI moves further below oversold
        signal_strength = (oversold - latest_rsi) / oversold
    elif latest_rsi > overbought:
        # Overbought - sell/flat signal
        signal = "flat"  # No shorting in baseline
        signal_strength = (latest_rsi - overbought) / (100 - overbought)
    elif latest_rsi < 50:
        # Below 50 - mild bearish, neutral
        signal = "neutral"
        signal_strength = (50 - latest_rsi) / 50
    else:
        # Above 50 - mild bullish, neutral
        signal = "neutral"
        signal_strength = (latest_rsi - 50) / 50
    
    metadata = {
        "period": period,
        "oversold": oversold,
        "overbought": overbought,
        "rsi": float(latest_rsi),
        "close": float(latest_close),
    }
    
    return StrategyResult(
        signal=signal,
        signal_strength=signal_strength,
        entry_price=latest_close,
        timestamp=latest_date,
        metadata=metadata,
    )


@register_strategy("bollinger")
def bollinger_band_strategy(
    data: pd.DataFrame,
    window: int = 20,
    num_std: float = 2.0,
) -> StrategyResult:
    """Bollinger Band Mean Reversion Strategy.
    
    Generates buy signals when price touches or crosses the lower band,
    and sell signals when price touches or crosses the upper band.
    
    Parameters
    ----------
    data : pd.DataFrame
        DataFrame with 'close', 'high', 'low' columns and a 'date' column
    window : int
        Lookback period (default: 20)
    num_std : float
        Number of standard deviations (default: 2.0)
        
    Returns
    -------
    StrategyResult
        Object containing signal and metadata
    """
    if "close" not in data.columns:
        raise ValueError("Data must contain 'close' column")
    
    close = data["close"]
    high = data.get("high", close)
    low = data.get("low", close)
    dates = data.get("date", pd.RangeIndex(len(data)))
    
    # Calculate Bollinger Bands
    bb = TechnicalIndicators.bb(close, window, num_std)
    latest_lower = bb["lower"].iloc[-1]
    latest_upper = bb["upper"].iloc[-1]
    latest_middle = bb["middle"].iloc[-1]
    latest_close = close.iloc[-1]
    latest_date = dates.iloc[-1] if len(dates) > 0 else None
    
    # Calculate position within bands
    band_width = latest_upper - latest_lower
    position = (latest_close - latest_lower) / band_width if band_width != 0 else 0.5
    
    # Generate signal
    if position <= 0.05:  # Near or below lower band
        signal = "long"
        signal_strength = (0.05 - position) / 0.05
    elif position >= 0.95:  # Near or above upper band
        signal = "flat"  # No shorting
        signal_strength = (position - 0.95) / 0.05
    else:
        # Within bands - mean reversion to middle
        signal = "neutral"
        signal_strength = abs(position - 0.5) * 2
    
    metadata = {
        "window": window,
        "num_std": num_std,
        "lower_band": float(latest_lower),
        "upper_band": float(latest_upper),
        "middle_band": float(latest_middle),
        "close": float(latest_close),
        "position_within_bands": float(position),
    }
    
    return StrategyResult(
        signal=signal,
        signal_strength=signal_strength,
        entry_price=latest_close,
        timestamp=latest_date,
        metadata=metadata,
    )


@register_strategy("breakout")
def breakout_strategy(
    data: pd.DataFrame,
    lookback: int = 20,
    breakout_type: str = "above",
) -> StrategyResult:
    """Breakout Strategy.
    
    Generates buy signals when price breaks above the highest high 
    over the lookback period (resistance), or below the lowest low 
    (support).
    
    Parameters
    ----------
    data : pd.DataFrame
        DataFrame with 'close', 'high', 'low' columns and a 'date' column
    lookback : int
        Lookback period for determining resistance/support (default: 20)
    breakout_type : str
        Type of breakout: "above" for resistance, "below" for support (default: "above")
        
    Returns
    -------
    StrategyResult
        Object containing signal and metadata
    """
    if "close" not in data.columns or "high" not in data.columns or "low" not in data.columns:
        raise ValueError("Data must contain 'close', 'high', 'low' columns")
    
    close = data["close"]
    high = data["high"]
    low = data["low"]
    dates = data.get("date", pd.RangeIndex(len(data)))
    
    # Calculate resistance (highest high over lookback) and support (lowest low)
    resistance = high.iloc[-(lookback + 1):].max()
    support = low.iloc[-(lookback + 1):].min()
    latest_close = close.iloc[-1]
    latest_date = dates.iloc[-1] if len(dates) > 0 else None
    
    # Generate signal
    if breakout_type == "above":
        if latest_close > resistance:
            signal = "long"
            signal_strength = (latest_close - resistance) / resistance
        elif latest_close < support:
            signal = "flat"  # No shorting in baseline
            signal_strength = (support - latest_close) / support
        else:
            signal = "neutral"
            signal_strength = 0.0
    elif breakout_type == "below":
        if latest_close < support:
            signal = "flat"  # No shorting
            signal_strength = (support - latest_close) / support
        elif latest_close > resistance:
            signal = "flat"
            signal_strength = (latest_close - resistance) / resistance
        else:
            signal = "neutral"
            signal_strength = 0.0
    else:
        signal = "neutral"
        signal_strength = 0.0
    
    metadata = {
        "lookback": lookback,
        "breakout_type": breakout_type,
        "resistance": float(resistance),
        "support": float(support),
        "close": float(latest_close),
    }
    
    return StrategyResult(
        signal=signal,
        signal_strength=signal_strength,
        entry_price=latest_close,
        timestamp=latest_date,
        metadata=metadata,
    )


@register_strategy("buy_hold")
def buy_hold_strategy(
    data: pd.DataFrame,
) -> StrategyResult:
    """Buy & Hold Baseline Strategy.
    
    Simple baseline that always holds a long position. Used as a benchmark
    for comparing strategy performance against market exposure.
    
    Parameters
    ----------
    data : pd.DataFrame
        DataFrame with 'close' price column and a 'date' column
        
    Returns
    -------
    StrategyResult
        Object containing signal and metadata
    """
    if "close" not in data.columns:
        raise ValueError("Data must contain 'close' column")
    
    close = data["close"]
    dates = data.get("date", pd.RangeIndex(len(data)))
    latest_close = close.iloc[-1]
    latest_date = dates.iloc[-1] if len(dates) > 0 else None
    
    # Always long - baseline benchmark
    signal = "long"
    signal_strength = 1.0
    
    metadata = {
        "close": float(latest_close),
    }
    
    return StrategyResult(
        signal=signal,
        signal_strength=signal_strength,
        entry_price=latest_close,
        timestamp=latest_date,
        metadata=metadata,
    )


# ============================================================
# Strategy Registry Exports
# ============================================================

# Export the registry for use by the API/frontend
STRATEGY_INFO: Dict[str, Dict[str, Any]] = {
    "ma_crossover": {
        "name": "Moving Average Crossover",
        "description": "Crosses short and long moving averages to generate signals",
        "parameters": [
            {"name": "short_window", "type": "int", "default": 10, "min": 1, "max": 50},
            {"name": "long_window", "type": "int", "default": 30, "min": 1, "max": 200},
        ],
    },
    "momentum": {
        "name": "Momentum",
        "description": "Momentum strategy based on price changes over lookback period",
        "parameters": [
            {"name": "lookback", "type": "int", "default": 20, "min": 1, "max": 100},
        ],
    },
    "mean_reversion": {
        "name": "Mean Reversion",
        "description": "Bets on price returning to mean using Bollinger Bands",
        "parameters": [
            {"name": "window", "type": "int", "default": 20, "min": 1, "max": 100},
            {"name": "num_std", "type": "float", "default": 2.0, "min": 1.0, "max": 5.0},
            {"name": "threshold", "type": "float", "default": 0.5, "min": 0.1, "max": 0.9},
        ],
    },
    "rsi": {
        "name": "RSI Strategy",
        "description": "RSI mean reversion or momentum approach",
        "parameters": [
            {"name": "period", "type": "int", "default": 14, "min": 1, "max": 50},
            {"name": "oversold", "type": "int", "default": 30, "min": 0, "max": 50},
            {"name": "overbought", "type": "int", "default": 70, "min": 50, "max": 100},
        ],
    },
    "bollinger": {
        "name": "Bollinger Band",
        "description": "Mean reversion using Bollinger Band width",
        "parameters": [
            {"name": "window", "type": "int", "default": 20, "min": 1, "max": 100},
            {"name": "num_std", "type": "float", "default": 2.0, "min": 1.0, "max": 5.0},
        ],
    },
    "breakout": {
        "name": "Breakout",
        "description": "Trades on price breaking above/below resistance/support",
        "parameters": [
            {"name": "lookback", "type": "int", "default": 20, "min": 1, "max": 100},
            {"name": "breakout_type", "type": "str", "default": "above", "options": ["above", "below"]},
        ],
    },
    "buy_hold": {
        "name": "Buy & Hold",
        "description": "Baseline benchmark - buy and hold asset",
        "parameters": [],
    },
}

# Also expose individual strategy functions
__all__ = [
    "STRATEGY_REGISTRY",
    "STRATEGY_INFO",
    "StrategyResult",
    "ma_crossover_strategy",
    "momentum_strategy",
    "mean_reversion_strategy",
    "rsi_strategy",
    "bollinger_band_strategy",
    "breakout_strategy",
    "buy_hold_strategy",
]