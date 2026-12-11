"""Technical indicators module for Veyra Quant.

Provides a comprehensive set of technical indicator calculations using
numpy and pandas. All indicators are designed to be pipeline-friendly
and handle missing data gracefully.
"""

import numpy as np
import pandas as pd
from typing import Union, Optional, Dict, Any
import logging

logger = logging.getLogger(__name__)


class TechnicalIndicators:
    """Container for technical indicator calculations."""
    
    @staticmethod
    def sma(series: pd.Series, window: int) -> pd.Series:
        """Simple Moving Average.
        
        Args:
            series: Price series (typically close prices)
            window: Lookback period
            
        Returns:
            Series with SMA values
        """
        return series.rolling(window=window, min_periods=1).mean()
    
    @staticmethod
    def ema(series: pd.Series, window: int) -> pd.Series:
        """Exponential Moving Average.
        
        Args:
            series: Price series (typically close prices)
            window: Lookback period
            
        Returns:
            Series with EMA values
        """
        return series.ewm(span=window, adjust=False, min_periods=1).mean()
    
    @staticmethod
    def rsi(series: pd.Series, window: int = 14) -> pd.Series:
        """Relative Strength Index.
        
        Args:
            series: Price series (typically close prices)
            window: Lookback period (default 14)
            
        Returns:
            RSI values ranging from 0 to 100
        """
        delta = series.diff()
        up = delta.clip(lower=0)
        down = -1 * delta.clip(upper=0)
        
        ma_up = up.ewm(com=window - 1, adjust=False, min_periods=1).mean()
        ma_down = down.ewm(com=window - 1, adjust=False, min_periods=1).mean()
        
        rs = ma_up / ma_down
        rsi = 100 - (100 / (1 + rs))
        
        return rsi
    
    @staticmethod
    def macd(
        series: pd.Series,
        fast_period: int = 12,
        slow_period: int = 26,
        signal_period: int = 9,
    ) -> Dict[str, pd.Series]:
        """Moving Average Convergence Divergence.
        
        Args:
            series: Price series (typically close prices)
            fast_period: Fast EMA period
            slow_period: Slow EMA period
            signal_period: Signal line EMA period
            
        Returns:
            Dictionary with 'macd', 'signal', 'histogram' keys
        """
        fast_ema = TechnicalIndicators.ema(series, fast_period)
        slow_ema = TechnicalIndicators.ema(series, slow_period)
        
        macd_line = fast_ema - slow_ema
        signal_line = TechnicalIndicators.ema(macd_line, signal_period)
        histogram = macd_line - signal_line
        
        return {
            "macd": macd_line,
            "signal": signal_line,
            "histogram": histogram,
        }
    
    @staticmethod
    def bb(
        series: pd.Series,
        window: int = 20,
        num_std: float = 2.0,
    ) -> Dict[str, pd.Series]:
        """Bollinger Bands.
        
        Args:
            series: Price series (typically close prices)
            window: Lookback period for middle band
            num_std: Number of standard deviations for bands
            
        Returns:
            Dictionary with 'middle', 'upper', 'lower' keys
        """
        middle = TechnicalIndicators.sma(series, window)
        std = series.rolling(window=window).std()
        
        upper = middle + (std * num_std)
        lower = middle - (std * num_std)
        
        return {
            "middle": middle,
            "upper": upper,
            "lower": lower,
        }
    
    @staticmethod
    def williams_r(
        high: pd.Series,
        low: pd.Series,
        close: pd.Series,
        window: int = 14,
    ) -> pd.Series:
        """Williams %R momentum oscillator.
        
        Args:
            high: High price series
            low: Low price series
            close: Close price series
            window: Lookback period (default 14)
            
        Returns:
            Williams %R values ranging from -100 to 0
        """
        highest_high = high.rolling(window=window).max()
        lowest_low = low.rolling(window=window).min()
        
        will_r = -((highest_high - close) / (highest_high - lowest_low)) * 100
        
        return will_r
    
    @staticmethod
    def adx(
        high: pd.Series,
        low: pd.Series,
        close: pd.Series,
        window: int = 14,
    ) -> pd.Series:
        """Average Directional Index - trend strength indicator.
        
        Args:
            high: High price series
            low: Low price series
            close: Close price series
            window: Lookback period (default 14)
            
        Returns:
            ADX values (positive number, higher = stronger trend)
        """
        # True range
        tr = pd.concat([
            high - low,
            (high - pd.shift(close, 1)).abs(),
            (low - pd.shift(close, 1)).abs(),
        ], axis=1).max(axis=1)
        
        # Smoothed True Range
        tr_smooth = tr.rolling(window=window).sum() / window
        
        # Directional Movement
        plus_dm = high.diff()
        minus_dm = -low.diff()
        
        plus_dm = plus_dm.where(plus_dm > 0, 0)
        minus_dm = minus_dm.where(minus_dm > 0, 0)
        
        plus_dm_smooth = plus_dm.rolling(window=window).sum() / window
        minus_dm_smooth = minus_dm.rolling(window=window).sum() / window
        
        # Directional Indicators
        plus_di = 100 * (plus_dm_smooth / tr_smooth)
        minus_di = 100 * (minus_dm_smooth / tr_smooth)
        
        # DX and ADX
        dx = 100 * (np.abs(plus_di - minus_di) / (plus_di + minus_di))
        adx = dx.rolling(window=window).sum() / window
        
        return adx
    
    @staticmethod
    def cci(
        high: pd.Series,
        low: pd.Series,
        close: pd.Series,
        window: int = 14,
    ) -> pd.Series:
        """Commodity Channel Index.
        
        Args:
            high: High price series
            low: Low price series
            close: Close price series
            window: Lookback period (default 14)
            
        Returns:
            CCI values
        """
        typical_price = (high + low + close) / 3
        sma_tp = TechnicalIndicators.sma(typical_price, window)
        mean_deviation = typical_price.rolling(window=window).apply(
            lambda x: np.mean(np.abs(x - np.mean(x))), raw=True
        )
        
        cci = (typical_price - sma_tp) / (0.015 * mean_deviation)
        
        return cci
    
    @staticmethod
    def turnover_volatility(
        volume: pd.Series,
        price: pd.Series,
        window: int = 20,
    ) -> pd.Series:
        """Volume-weighted volatility measure."""
        price_changes = price.pct_change().abs()
        weighted_vol = (price_changes * volume).rolling(window=window).sum() / volume.rolling(window=window).sum()
        return weighted_vol


# Create default instance
default_indicators = TechnicalIndicators()


def calculate_sma(series: pd.Series, window: int = 20) -> pd.Series:
    """Convenience function for SMA calculation."""
    return default_indicators.sma(series, window)


def calculate_rsi(series: pd.Series, window: int = 14) -> pd.Series:
    """Convenience function for RSI calculation."""
    return default_indicators.rsi(series, window)


def calculate_macd(
    series: pd.Series,
    fast_period: int = 12,
    slow_period: int = 26,
    signal_period: int = 9,
) -> Dict[str, pd.Series]:
    """Convenience function for MACD calculation."""
    return default_indicators.macd(series, fast_period, slow_period, signal_period)


def calculate_bb(
    series: pd.Series,
    window: int = 20,
    num_std: float = 2.0,
) -> Dict[str, pd.Series]:
    """Convenience function for Bollinger Bands calculation."""
    return default_indicators.bb(series, window, num_std)