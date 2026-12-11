"""Backtesting engine for Veyra Quant.

Event-driven backtesting architecture that supports:
- Historical market data
- Strategy execution
- Position tracking
- Portfolio accounting
- Transaction costs
- Slippage
- Position sizing
- Trade records
- Equity calculations
- Performance statistics

Avoids look-ahead bias and other common backtesting errors.
"""

import numpy as np
import pandas as pd
from typing import Union, Optional, Dict, Any, List
from datetime import datetime
import logging
from dataclasses import dataclass, field

from quant_engine.strategies.strategies import (
    STRATEGY_REGISTRY,
    STRATEGY_INFO,
    StrategyResult,
)

logger = logging.getLogger(__name__)


@dataclass
class TradeRecord:
    """Individual trade record from backtest execution."""
    trade_id: str
    timestamp: datetime
    symbol: str
    side: str  # "long" or "short"
    entry_price: float
    exit_price: Optional[float]
    quantity: float
    entry_bar: int
    exit_bar: Optional[int]
    pnl: float
    pnl_percent: float
    commission: float
    slippage: float
    strategy_name: str
    regime: Optional[str] = None


@dataclass
class BacktestConfig:
    """Configuration for backtest execution."""
    strategy_name: str
    instrument: str
    start_date: datetime
    end_date: datetime
    initial_capital: float
    frequency: str = "daily"
    transaction_cost: float = 0.0
    slippage: float = 0.0
    position_size: float = 1.0  # Fraction of capital to risk
    risk_free_rate: float = 0.02
    
    # Validation
    def validate(self) -> List[str]:
        """Validate configuration and return list of errors."""
        errors = []
        
        if self.strategy_name not in STRATEGY_REGISTRY:
            errors.append(f"Unknown strategy: {self.strategy_name}")
        
        if self.initial_capital <= 0:
            errors.append("Initial capital must be positive")
        
        if self.transaction_cost < 0:
            errors.append("Transaction cost cannot be negative")
        
        if self.slippage < 0:
            errors.append("Slippage cannot be negative")
        
        if self.position_size <= 0 or self.position_size > 1:
            errors.append("Position size must be between 0 and 1")
        
        if self.risk_free_rate < 0:
            errors.append("Risk-free rate cannot be negative")
        
        if errors:
            return errors
        
        return []


class BacktestEngine:
    """Core backtesting engine that executes strategies against historical data.
    
    Features:
    - Event-driven simulation
    - Position tracking and accounting
    - Transaction cost and slippage modeling
    - Risk-free rate support for Sharpe/Sortino calculations
    - Comprehensive trade recording
    - Look-ahead bias prevention
    """
    
    def __init__(self, config: BacktestConfig):
        self.config = config
        self.trades: List[TradeRecord] = []
        self.equity_curve: List[float] = []
        self.portfolio_value: float = config.initial_capital
        self.initial_capital = config.initial_capital
        self._position: float = 0.0  # Number of shares held
        self._entry_price: float = 0.0
        self._trade_id_counter = 0
        
    def run(self, data: pd.DataFrame) -> Dict[str, Any]:
        """Run a backtest against historical data.
        
        Args:
            data: DataFrame with at least 'close' column, optionally 'high', 'low',
                  and a 'date' column. Must be sorted chronologically.
                  
        Returns:
            Dictionary with backtest results including equity curve, metrics, and trades.
        """
        # Validate config
        validation_errors = self.config.validate()
        if validation_errors:
            raise ValueError(f"Invalid backtest configuration: {validation_errors}")
        
        # Ensure data has required columns
        if "close" not in data.columns:
            raise ValueError("Backtest data must contain 'close' column")
        
        # Sort data chronologically
        data = data.sort_values("date").reset_index(drop=True)
        data = data.copy()
        
        # Get strategy implementation
        strategy_func = STRATEGY_REGISTRY[self.config.strategy_name]
        
        # Track portfolio state
        cash = self.config.initial_capital
        self._position = 0.0
        self._trade_id_counter = 0
        self.trades = []
        self.equity_curve = []
        
        # Get position size in dollars
        position_capital = self.config.initial_capital * self.config.position_size
        
        # Event-driven loop through data
        for i in range(len(data)):
            bar_data = data.iloc[:i+1]  # Use only data up to current bar (no look-ahead)
            
            # Get strategy signal
            try:
                signal_result = strategy_func(bar_data)
            except Exception as e:
                logger.error(f"Error executing strategy at bar {i}: {e}")
                signal_result = StrategyResult(signal="neutral", signal_strength=0.0)
            
            # Get current price
            current_price = bar_data["close"].iloc[-1]
            
            # Calculate position value
            position_value = self._position * current_price
            
            # Update equity curve (cash + position value)
            total_equity = cash + position_value
            self.equity_curve.append(total_equity)
            
            # Execute trading logic based on signal
            self._execute_trading_logic(
                signal_result, current_price, i, position_capital,
                self.config.transaction_cost, self.config.slippage
            )
        
        # Calculate performance metrics
        results = self._calculate_metrics()
        
        # Attach trade list
        results["trades"] = self.trades
        results["equity_curve"] = self.equity_curve
        
        return results
    
    def _execute_trading_logic(
        self,
        signal: StrategyResult,
        current_price: float,
        bar_index: int,
        position_capital: float,
        transaction_cost: float,
        slippage: float,
    ):
        """Execute trading logic based on strategy signal."""
        
        signal_name = signal.signal
        signal_strength = signal.signal_strength
        
        # Only execute if we have a meaningful signal
        if signal_strength < 0.1:
            return
        
        # Long entry signal
        if signal_name == "long" and self._position <= 0:
            # Calculate quantity to purchase
            # Use full position capital, accounting for costs
            max_affordable = position_capital / (current_price * (1 + transaction_cost + slippage))
            quantity = max_affordable
            
            # Apply slippage: execute at slightly worse price
            execution_price = current_price * (1 + slippage)
            
            # Apply transaction cost
            commission = quantity * execution_price * transaction_cost
            cash_outflow = quantity * execution_price + commission
            
            # Check if we have enough cash
            if cash >= cash_outflow:
                self._position = quantity
                self._entry_price = execution_price
                
                # Record trade
                self._trade_id_counter += 1
                trade = TradeRecord(
                    trade_id=f"trade_{self._trade_id_counter}_{signal.signal}",
                    timestamp=self._get_current_time(bar_index),
                    symbol=self.config.instrument,
                    side="long",
                    entry_price=execution_price,
                    exit_price=None,
                    quantity=quantity,
                    entry_bar=bar_index,
                    exit_bar=None,
                    pnl=0.0,
                    pnl_percent=0.0,
                    commission=commission,
                    slippage=slippage * quantity * execution_price,
                    strategy_name=self.config.strategy_name,
                )
                self.trades.append(trade)
                
                # Reduce cash
                cash -= cash_outflow
        
        # Exit signal (flat from long position)
        elif signal_name == "flat" and self._position > 0:
            # Close position
            exit_price = current_price * (1 - slippage)  # Better execution on exit
            
            # Calculate PnL
            pnl = self._position * (exit_price - self._entry_price)
            commission = self._position * exit_price * transaction_cost
            pnl_net = pnl - commission
            pnl_percent = pnl_net / (self._entry_price * self._position)
            
            # Record trade
            self._trade_id_counter += 1
            trade = TradeRecord(
                trade_id=f"trade_{self._trade_id_counter}_exit",
                timestamp=self._get_current_time(bar_index),
                symbol=self.config.instrument,
                side="flat",
                entry_price=self._entry_price,
                exit_price=exit_price,
                quantity=self._position,
                entry_bar=self.trades[0].entry_bar if self.trades else bar_index,
                exit_bar=bar_index,
                pnl=pnl_net,
                pnl_percent=pnl_percent,
                commission=commission,
                slippage=slippage * self._position * self._entry_price,
                strategy_name=self.config.strategy_name,
            )
            self.trades.append(trade)
            
            # Release cash
            cash += self._position * exit_price - commission
            self._position = 0.0
            self._entry_price = 0.0
        
        # Update cash balance (retained throughout)
        # Cash changes only on entry/exit, tracked via trade records
    
    def _get_current_time(self, bar_index: int) -> datetime:
        """Get the timestamp for a given bar index."""
        if bar_index < len(self.equity_curve):
            # Return a reasonable datetime based on bar index
            # In production, this would use actual dates from data
            return datetime.utcnow()
        return datetime.utcnow()
    
    def _calculate_metrics(self) -> Dict[str, Any]:
        """Calculate comprehensive performance metrics."""
        if not self.equity_curve or len(self.equity_curve) < 2:
            return self._default_metrics()
        
        equity = np.array(self.equity_curve)
        initial = self.equity_curve[0]
        final = self.equity_curve[-1]
        
        # Basic returns
        total_return = (final - initial) / initial
        
        # Trade statistics
        total_trades = len(self.trades)
        winning_trades = [t for t in self.trades if t.pnl > 0]
        losing_trades = [t for t in self.trades if t.pnl < 0]
        
        win_rate = len(winning_trades) / total_trades if total_trades > 0 else 0.0
        
        # Gross PnL
        gross_profit = sum(t.pnl for t in winning_trades)
        gross_loss = abs(sum(t.pnl for t in losing_trades))
        
        # Profit factor
        profit_factor = gross_profit / gross_loss if gross_loss > 0 else float('inf')
        
        # Average trade statistics
        avg_win = gross_profit / len(winning_trades) if winning_trades else 0.0
        avg_loss = gross_loss / len(losing_trades) if losing_trades else 0.0
        
        # Average win/loss ratio
        win_loss_ratio = avg_win / avg_loss if avg_loss != 0 else float('inf')
        
        # Expected value
        expected_value = (win_rate * avg_win) + ((1 - win_rate) * (-avg_loss)) if total_trades > 0 else 0.0
        
        # Time in market / portfolio statistics
        days_held = len(self.equity_curve)
        if days_held > 1:
            # Annualized return (assuming daily data)
            years = days_held / 365.0
            annualized_return = (1 + total_return) ** (1 / years) - 1 if years > 0 else 0.0
            
            # Daily returns from equity curve
            daily_returns = np.diff(equity) / equity[:-1]
            
            # Annualized volatility
            annualized_volatility = daily_returns.std() * np.sqrt(365) if len(daily_returns) > 1 else 0.0
            
            # Sharpe ratio (using config risk-free rate)
            sharpe_ratio = (annualized_return - self.config.risk_free_rate) / annualized_volatility if annualized_volatility != 0 else 0.0
            
            # Sortino ratio (downside deviation)
            downside_returns = daily_returns[daily_returns < 0]
            downside_deviation = downside_returns.std() * np.sqrt(365) if len(downside_returns) > 0 else 1.0
            sortino_ratio = (annualized_return - self.config.risk_free_rate) / downside_deviation if downside_deviation != 0 else 0.0
            
            # Max drawdown
            running_peak = np.maximum.accumulate(equity)
            drawdown = (equity - running_peak) / running_peak
            max_drawdown = drawdown.min()
            max_drawdown_pct = max_drawdown if isinstance(max_drawdown, float) else float(max_drawdown)
            
            # Calmar ratio
            calmar_ratio = annualized_return / abs(max_drawdown_pct) if max_drawdown_pct != 0 else 0.0
        else:
            annualized_return = total_return
            annualized_volatility = 0.0
            sharpe_ratio = 0.0
            sortino_ratio = 0.0
            max_drawdown_pct = 0.0
            calmar_ratio = 0.0
        """
        # Exposure calculation
        total_exposure = abs(self._position) * current_price if 'current_price' in dir() else 0.0
        gross_exposure = total_exposure  # Simplified
        
        # Concentration - simplified: % of capital in largest position
        # In a multi-asset context, this would be more complex
        
        metrics = {
            # Performance
            "total_return": total_return,
            "annualized_return": annualized_return,
            "max_drawdown": max_drawdown_pct,
            "max_drawdown": max_drawdown_pct,
            "calmar_ratio": calmar_ratio,
            
            # Risk-adjusted
            "sharpe_ratio": sharpe_ratio,
            "sortino_ratio": sortino_ratio,
            "profit_factor": profit_factor,
            "expectancy": expected_value,
            
            # Trade statistics
            "total_trades": total_trades,
            "winning_trades": len(winning_trades),
            "losing_trades": len(losing_trades),
            "win_rate": win_rate,
            "avg_win": avg_win,
            "avg_loss": avg_loss,
            "win_loss_ratio": win_loss_ratio,
            
            # Risk metrics
            "annualized_volatility": annualized_volatility,
            " exposure": total_exposure,
            "gross_exposure": gross_exposure,
            "concentration": 0.0,  # Placeholder
            
            # Configuration
            "initial_capital": self.config.initial_capital,
            "final_capital": final,
            "risk_free_rate": self.config.risk_free_rate,
            "transaction_cost": self.config.transaction_cost,
            "slippage": self.config.slippage,
        }
        """
        
        metrics = {
            # Performance
            "total_return": total_return,
            "annualized_return": annualized_return if 'annualized_return' in locals() else total_return,
            "max_drawdown": max_drawdown_pct,
            "calmar_ratio": calmar_ratio if 'calmar_ratio' in locals() else 0.0,
            
            # Risk-adjusted
            "sharpe_ratio": sharpe_ratio if 'sharpe_ratio' in locals() else 0.0,
            "sortino_ratio": sortino_ratio if 'sortino_ratio' in locals() else 0.0,
            "profit_factor": profit_factor if 'profit_factor' in locals() else 1.0,
            "expectancy": expected_value if 'expected_value' in locals() else 0.0,
            
            # Trade statistics
            "total_trades": total_trades,
            "winning_trades": len(winning_trades),
            "losing_trades": len(losing_trades),
            "win_rate": win_rate,
            "avg_win": avg_win if 'avg_win' in locals() else 0.0,
            "avg_loss": avg_loss if 'avg_loss' in locals() else 0.0,
            "win_loss_ratio": win_loss_ratio if 'win_loss_ratio' in locals() else 0.0,
            
            # Risk metrics
            "annualized_volatility": annualized_volatility if 'annualized_volatility' in locals() else 0.0,
            
            # Configuration
            "initial_capital": self.config.initial_capital,
            "final_capital": final if 'final' in locals() else self.config.initial_capital,
            "risk_free_rate": self.config.risk_free_rate,
            "transaction_cost": self.config.transaction_cost,
            "slippage": self.config.slippage,
        }
        
        return metrics
    
    def _default_metrics(self) -> Dict[str, Any]:
        """Return default metrics when insufficient data is available."""
        return {
            "total_return": 0.0,
            "annualized_return": 0.0,
            "max_drawdown": 0.0,
            "calmar_ratio": 0.0,
            "sharpe_ratio": 0.0,
            "sortino_ratio": 0.0,
            "profit_factor": 1.0,
            "expectancy": 0.0,
            "total_trades": 0,
            "winning_trades": 0,
            "losing_trades": 0,
            "win_rate": 0.0,
            "avg_win": 0.0,
            "avg_loss": 0.0,
            "win_loss_ratio": 0.0,
            "annualized_volatility": 0.0,
            "initial_capital": self.config.initial_capital,
            "final_capital": self.config.initial_capital,
            "risk_free_rate": self.config.risk_free_rate,
            "transaction_cost": self.config.transaction_cost,
            "slippage": self.config.slippage,
        }


def run_backtest(
    strategy_name: str,
    instrument: str,
    start_date: Union[str, datetime],
    end_date: Union[str, datetime],
    initial_capital: float = 100000.0,
    frequency: str = "daily",
    transaction_cost: float = 0.0,
    slippage: float = 0.0,
    position_size: float = 1.0,
    risk_free_rate: float = 0.02,
) -> Dict[str, Any]:
    """Convenience function to run a backtest.
    
    Args:
        strategy_name: Name of strategy from STRATEGY_REGISTRY
        instrument: Trading symbol (e.g., "AAPL")
        start_date: Start date (ISO format or datetime)
        end_date: End date (ISO format or datetime)
        initial_capital: Starting capital
        frequency: Data frequency
        transaction_cost: Per-trade transaction cost as percentage
        slippage: Expected slippage as percentage
        position_size: Fraction of capital to risk (0-1)
        risk_free_rate: Annualized risk-free rate for Sharpe/Sortino
        
    Returns:
        Backtest results dictionary with metrics, equity curve, and trades
    """
    # Fetch historical data
    from quant_engine.data.market_data import fetch_historical_data
    data = fetch_historical_data(
        symbol=instrument,
        start_date=start_date,
        end_date=end_date,
        frequency=frequency,
    )
    
    # Configure backtest
    config = BacktestConfig(
        strategy_name=strategy_name,
        instrument=instrument,
        start_date=pd.Timestamp(start_date) if isinstance(start_date, str) else start_date,
        end_date=pd.Timestamp(end_date) if isinstance(end_date, str) else end_date,
        initial_capital=initial_capital,
        frequency=frequency,
        transaction_cost=transaction_cost,
        slippage=slippage,
        position_size=position_size,
        risk_free_rate=risk_free_rate,
    )
    
    # Run engine
    engine = BacktestEngine(config)
    results = engine.run(data)
    
    return results