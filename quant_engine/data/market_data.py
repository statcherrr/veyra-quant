"""Market data fetching module for Veyra Quant.

Provides provider-independent market data layer with free data sources
(yfinance, Stooq). Handles data normalization, timestamp consistency,
frequency handling, missing-data handling, and duplicate detection.
"""

import yfinance as yf
import pandas as pd
import numpy as np
from datetime import datetime, timedelta
from typing import Optional, Dict, Any, List, Union
import logging

logger = logging.getLogger(__name__)


class MarketDataProvider:
    """Provider-independent market data handler."""
    
    PROVIDERS = ["yfinance"]
    
    def __init__(self, provider: str = "yfinance"):
        self.provider = provider
        self.cache: Dict[str, pd.DataFrame] = {}
    
    def fetch_historical_data(
        self,
        symbol: str,
        start_date: Union[str, datetime],
        end_date: Union[str, datetime],
        frequency: str = "daily",
        auto_adjust: bool = True,
    ) -> pd.DataFrame:
        """Fetch historical market data from the configured provider.
        
        Args:
            symbol: Trading symbol (e.g., "AAPL", "GC=F")
            start_date: Start date (ISO format or datetime)
            end_date: End date (ISO format or datetime)
            frequency: Data frequency ("daily", "hourly", "minute")
            auto_adjust: Whether to adjust for dividends and splits
            
        Returns:
            DataFrame with columns: date, open, high, low, close, volume,
            returns, log_returns
        """
        cache_key = f"{symbol}_{frequency}_{start_date}_{end_date}"
        
        if cache_key in self.cache:
            df = self.cache[cache_key]
            logger.info(f"Cache hit for {cache_key}")
            return df
        
        try:
            logger.info(f"Fetching {frequency} data for {symbol} from {start_date} to {end_date}")
            
            # yfinance ticker
            ticker = yf.Ticker(str(symbol))
            
            # Map frequency to yfinance interval
            interval_map = {
                "daily": "1d",
                "hourly": "1h",
                "minute": "1m",
            }
            interval = interval_map.get(frequency, "1d")
            
            # Fetch historical data
            hist = ticker.history(
                start=pd.Timestamp(start_date),
                end=pd.Timestamp(end_date),
                interval=interval,
                auto_adjust=auto_adjust,
            )
            
            if hist.empty:
                logger.warning(f"No data returned for {symbol} from {start_date} to {end_date}")
                # Try without auto_adjust
                hist = ticker.history(
                    start=pd.Timestamp(start_date),
                    end=pd.Timestamp(end_date),
                    interval=interval,
                    auto_adjust=False,
                )
            
            if hist.empty:
                raise ValueError(f"No historical data available for {symbol}")
            
            # Normalize and format
            df = hist[["Open", "High", "Low", "Close", "Volume"]].copy()
            df.columns = ["open", "high", "low", "close", "volume"]
            df["symbol"] = str(symbol)
            df["date"] = df.index
            df = df.reset_index(drop=True)
            
            # Calculate returns
            df["returns"] = df["close"].pct_change()
            df["log_returns"] = np.log(df["close"] / df["close"].shift(1))
            
            # Drop rows with NaN returns (first row)
            df = df.dropna(subset=["returns", "log_returns"])
            
            # Handle missing data
            df = self._handle_missing_data(df)
            
            # Detect and handle duplicates
            df = self._handle_duplicates(df)
            
            # Sort by date
            df = df.sort_values("date").reset_index(drop=True)
            
            # Cache the result
            self.cache[cache_key] = df
            
            logger.info(f"Fetched {len(df)} rows for {symbol}")
            return df
            
        except Exception as e:
            logger.error(f"Error fetching data for {symbol}: {e}")
            raise
    
    def _handle_missing_data(self, df: pd.DataFrame) -> pd.DataFrame:
        """Handle missing data points using interpolation."""
        # Interpolate missing values for OHLC
        for col in ["open", "high", "low", "close"]:
            if df[col].isna().any():
                df[col] = df[col].interpolate(method="linear")
        
        # Forward fill remaining NaNs
        df = df.ffill()
        
        return df
    
    def _handle_duplicates(self, df: pd.DataFrame) -> pd.DataFrame:
        """Detect and handle duplicate date entries."""
        # Check for duplicate dates
        dupes = df[df.duplicated(subset=["date"], keep=False)]
        if not dupes.empty:
            logger.warning(f"Found {len(dupes)} duplicate date entries, resolving...")
            # Keep the last occurrence
            df = df.drop_duplicates(subset=["date"], keep="last")
        
        return df
    
    def get_available_symbols(self, asset_class: Optional[str] = None) -> List[str]:
        """Get list of available symbols. 
        Note: yfinance doesn't support a direct symbol listing API,
        so this returns commonly traded symbols."""
        common_symbols = [
            "AAPL", "MSFT", "GOOGL", "AMZN", "TSLA",
            "SPY", "QQQ", "IWM",  # ETFs
            "GC=F", "CL=F", "NG=F",  # Commodities
            "EURUSD=X", "USDJPY=X",  # Forex
        ]
        if asset_class:
            # Filter by asset class if possible
            return [s for s in common_symbols if self._matches_asset_class(s, asset_class)]
        return common_symbols
    
    def _matches_asset_class(self, symbol: str, asset_class: str) -> bool:
        """Check if symbol matches asset class."""
        class_map = {
            "equity": ["AAPL", "MSFT", "GOOGL", "AMZN", "TSLA", "SPY", "QQQ", "IWM"],
            "commodity": ["GC=F", "CL=F", "NG=F"],
            "forex": ["EURUSD=X", "USDJPY=X"],
        }
        return symbol in class_map.get(asset_class, [])


# Create default instance
default_provider = MarketDataProvider()


def fetch_historical_data(
    symbol: str,
    start_date: Union[str, datetime],
    end_date: Union[str, datetime],
    frequency: str = "daily",
    **kwargs,
) -> pd.DataFrame:
    """Convenience function to fetch historical market data."""
    return default_provider.fetch_historical_data(
        symbol, start_date, end_date, frequency, **kwargs
    )


def get_available_symbols(asset_class: Optional[str] = None) -> List[str]:
    """Convenience function to get available symbols."""
    return default_provider.get_available_symbols(asset_class)