"""Risk calculations module for Veyra Quant.

Implements quantitative risk metrics with documented calculation conventions
and clearly defined assumptions. All metrics are computed from backtest results
to ensure consistency between backend and frontend.

Metrics implemented:
- Sharpe ratio
- Sortino ratio
- Maximum drawdown
- Volatility (annualized)
- Value at Risk (VaR)
- Conditional Value at Risk (CVaR)
- Exposure and concentration
- Risk-adjusted performance measures
"""

import numpy as np
import pandas as pd
from typing import Union, Optional, Dict, Any
import logging
from dataclasses import dataclass

logger = logging.getLogger(__name__)


@dataclass
class RiskMetrics:
    """Container for calculated risk metrics."""
    # Return metrics
    total_return: float = 0.0
    annualized_return: float = 0.0
    
    # Risk-adjusted metrics
    sharpe_ratio: float = 0.0
    sortino_ratio: float = 0.0
    calmar_ratio: float = 0.0
    
    # Drawdown metrics
    max_drawdown: float = 0.0
    current_drawdown: float = 0.0
    drawdown_duration: int = 0
    
    # Volatility
    annualized_volatility: float = 0.0
    daily_volatility: float = 0.0
    
    # VaR metrics
    value_at_risk_95: float = 0.0
    value_at_risk_99: float = 0.0
    conditional_var_95: float = 0.0
    conditional_var_99: float = 0.0
    
    # Risk metrics
    risk_free_rate: float = 0.02
    exposure: float = 0.0
    gross_exposure: float = 0.0
    concentration: float = 0.0  # % in largest position
    
    # Trade statistics
    total_trades: int = 0
    win_rate: float = 0.0
    profit_factor: float = 0.0
    expectancy: float = 0.0


class RiskCalculator:
    """Comprehensive risk metric calculations for backtest results."""
    
    def __init__(self, risk_free_rate: float = 0.02):
        self.risk_free_rate = risk_free_rate
        self.daily_rreturns: Optional[np.ndarray] = None
        self.equity_curve: Optional[np.ndarray] = None
    
    def from_equity_curve(
        self,
        equity_curve: Union[List[float], np.ndarray, pd.Series],
        risk_free_rate: Optional[float] = None,
        trading_days: int = 365,
    ) -> RiskMetrics:
        """Calculate risk metrics from an equity curve.
        
        Args:
            equity_curve: Time series of portfolio values
            risk_free_rate: Annualized risk-free rate (overrides instance rate)
            trading_days: Number of trading days per year (default 365)
            
        Returns:
            RiskMetrics object with all calculated metrics
        """
        if risk_free_rate is not None:
            self.risk_free_rate = risk_free_rate
        
        equity = np.array(equity_curve, dtype=float)
        
        if len(equity) < 2:
            return RiskMetrics(risk_free_rate=self.risk_free_rate)
        
        # Calculate daily returns
        self.daily_returns = np.diff(equity) / equity[:-1]
        self.equity_curve = equity
        
        return self._calculate_all_metrics(trading_days)
    
    def from_returns(
        self,
        returns: Union[List[float], np.ndarray, pd.Series],
        risk_free_rate: Optional[float] = None,
        trading_days: int = 365,
    ) -> RiskMetrics:
        """Calculate risk metrics from return series.
        
        Args:
            returns: Series of periodic returns
            risk_free_rate: Annualized risk-free rate (overrides instance rate)
            trading_days: Number of trading days per year
            
        Returns:
            RiskMetrics object
        """
        if risk_free_rate is not None:
            self.risk_free_rate = risk_free_rate
        
        rets = np.array(returns, dtype=float)
        
        if len(rets) < 2:
            return RiskMetrics(risk_free_rate=self.risk_free_rate)
        
        # Store returns for later use if needed
        self.daily_returns = rets
        
        # Calculate from returns directly
        initial = rets[0] if len(rets) > 0 else 0
        final = rets[-1] if len(rets) > 0 else 0
        total_return = final - rets[0] if len(rets) > 0 else 0
        
        # For a return series, we need to reconstruct equity or annualize
        # Assume these are periodic returns that compound
        compound_factor = np.prod(1 + rets) if len(rets) > 0 else 1.0
        total_return = compound_factor - 1.0
        
        n_periods = len(rets)
        years = n_periods / trading_days
        
        if years > 0:
            annualized_return = (1 + total_return) ** (1 / years) - 1
        else:
            annualized_return = total_return
        
        # Volatility
        self.daily_returns = rets
        annualized_volatility = rets.std() * np.sqrt(trading_days)
        
        # Sharpe ratio
        sharpe_ratio = (annualized_return - self.risk_free_rate) / annualized_volatility if annualized_volatility != 0 else 0.0
        
        # Sortino ratio - downside deviation only
        downside_returns = rets[rets < 0]
        downside_deviation = downside_returns.std() * np.sqrt(trading_days) if len(downside_returns) > 0 else 1.0
        sortino_ratio = (annualized_return - self.risk_free_rate) / downside_deviation if downside_deviation != 0 else 0.0
        
        # Max drawdown (need equity curve for this, so use a simplified approach)
        # For return-only data, we'll mark as not available
        max_drawdown = 0.0
        calmar_ratio = annualized_return / abs(max_drawdown) if max_drawdown != 0 else 0.0
        
        # VaR calculations
        # Parametric VaR using normal distribution
        var_95 = -1.645 * annualized_volatility * np.sqrt(1/trading_days) if annualized_volatility != 0 else 0.0
        var_99 = -2.326 * annualized_volatility * np.sqrt(1/trading_days) if annualized_volatility != 0 else 0.0
        
        # CVaR (Expected Shortfall) - expected loss given VaR is breached
        if len(downside_returns) > 0:
            cvar_95 = np.mean(downside_returns[downside_returns <= var_95]) if var_95 != 0 else downside_returns.mean()
            cvar_99 = np.mean(downside_returns[downside_returns <= var_99]) if var_99 != 0 else downside_returns.mean()
        else:
            cvar_95 = 0.0
            cvar_99 = 0.0
        
        return RiskMetrics(
            total_return=total_return,
            annualized_return=annualized_return,
            sharpe_ratio=sharpe_ratio,
            sortino_ratio=sortino_ratio,
            max_drawdown=max_drawdown,
            annualized_volatility=annualized_volatility,
            value_at_risk_95=var_95,
            value_at_risk_99=var_99,
            conditional_var_95=cvar_95,
            conditional_var_99=cvar_99,
            risk_free_rate=self.risk_free_rate,
        )
    
    def _calculate_all_metrics(self, trading_days: int = 365) -> RiskMetrics:
        """Calculate all risk metrics from stored daily returns and equity curve."""
        if self.daily_returns is None or len(self.daily_returns) < 2:
            return RiskMetrics(risk_free_rate=self.risk_free_rate)
        
        rets = self.daily_returns
        equity = self.equity_curve
        
        if equity is None or len(equity) < 2:
            # Cannot calculate drawdown without equity curve
            return self._from_returns_only(rets, trading_days)
        
        # --- From equity curve ---
        
        initial = equity[0]
        final = equity[-1]
        total_return = (final - initial) / initial
        
        # Annualized return
        years = len(equity) / trading_days
        annualized_return = (1 + total_return) ** (1 / years) - 1 if years > 0 else total_return
        
        # Volatility
        annualized_volatility = rets.std() * np.sqrt(trading_days)
        
        # Sharpe ratio
        sharpe_ratio = (annualized_return - self.risk_free_rate) / annualized_volatility if annualized_volatility != 0 else 0.0
        
        # Sortino ratio
        downside_returns = rets[rets < 0]
        downside_deviation = downside_returns.std() * np.sqrt(trading_days) if len(downside_returns) > 0 else 1.0
        sortino_ratio = (annualized_return - self.risk_free_rate) / downside_deviation if downside_deviation != 0 else 0.0
        
        # Max drawdown
        running_peak = np.maximum.accumulate(equity)
        drawdown = (equity - running_peak) / running_peak
        max_drawdown = drawdown.min()
        
        # Calmar ratio
        calmar_ratio = annualized_return / abs(max_drawdown) if max_drawdown != 0 else 0.0
        
        # --- VaR and CVaR ---
        # Parametric VaR (assuming normal distribution of returns)
        # VaR at daily level, then we can annualize or keep daily
        var_daily_95 = -1.645 * rets.std()
        var_daily_99 = -2.326 * rets.std()
        
        # Scale VaR to sqrt(n) convention for n-day holding
        var_95 = var_daily_95 * np.sqrt(trading_days) if trading_days else 0.0
        var_99 = var_daily_99 * np.sqrt(trading_days) if trading_days else 0.0
        
        # CVaR (Expected Shortfall) - conditional expectation given VaR breach
        if len(downside_returns) > 0:
            cvar_95 = np.mean(downside_returns[downside_returns <= var_daily_95]) if var_daily_95 else downside_returns.mean()
            cvar_99 = np.mean(downside_returns[downside_returns <= var_daily_99]) if var_daily_99 else downside_returns.mean()
        else:
            cvar_95 = 0.0
            cvar_99 = 0.0
        
        # --- Drawdown duration ---
        # How many consecutive days in max drawdown
        in_drawdown = drawdown < max_drawdown * 0.5  # threshold for "in drawdown"
        drawdown_duration = int(np.max(in_drawdown.nonzero()[0]) + 1) if np.any(in_drawdown) else 0
        
        # --- Exposure metrics ---
        # Final position exposure
        final_price = equity[-1]
        initial_price = equity[0]
        price_change_pct = (final_price - initial_price) / initial_price if initial_price != 0 else 0
        
        # Simplified exposure: absolute return volatility as proxy
        exposure = annualized_volatility
        gross_exposure = abs(exposure)
        # Concentration: inverse of number of turnovers, simplified
        concentration = 1.0 / max(1, len(set(range(len(equity))))) if len(equity) > 0 else 0.0
        
        return RiskMetrics(
            # Return metrics
            total_return=total_return,
            annualized_return=annualized_return,
            
            # Risk-adjusted
            sharpe_ratio=sharpe_ratio,
            sortino_ratio=sortino_ratio,
            calmar_ratio=calmar_ratio,
            
            # Drawdown
            max_drawdown=max_drawdown,
            drawdown_duration=drawdown_duration,
            
            # Volatility
            annualized_volatility=annualized_volatility,
            daily_volatility=rets.std(),
            
            # VaR
            value_at_risk_95=var_95,
            value_at_risk_99=var_99,
            conditional_var_95=cvar_95,
            conditional_var_99=cvar_99,
            
            # Risk
            risk_free_rate=self.risk_free_rate,
            exposure=exposure,
            gross_exposure=gross_exposure,
            concentration=concentration,
        )
    
    def _from_returns_only(self, rets: np.ndarray, trading_days: int) -> RiskMetrics:
        """Calculate metrics from returns only (no equity curve)."""
        if len(rets) < 2:
            return RiskMetrics(risk_free_rate=self.risk_free_rate)
        
        compound_factor = np.prod(1 + rets)
        total_return = compound_factor - 1.0
        n_periods = len(rets)
        years = n_periods / trading_days
        annualized_return = (1 + total_return) ** (1 / years) - 1 if years > 0 else total_return
        annualized_volatility = rets.std() * np.sqrt(trading_days)
        
        sharpe_ratio = (annualized_return - self.risk_free_rate) / annualized_volatility if annualized_volatility != 0 else 0.0
        downside_returns = rets[rets < 0]
        downside_deviation = downside_returns.std() * np.sqrt(trading_days) if len(downside_returns) > 0 else 1.0
        sortino_ratio = (annualized_return - self.risk_free_rate) / downside_deviation if downside_deviation != 0 else 0.0
        
        # Cannot calculate drawdown without equity curve
        max_drawdown = 0.0
        calmar_ratio = annualized_return / abs(max_drawdown) if max_drawdown != 0 else 0.0
        
        # Parametric VaR
        var_daily_95 = -1.645 * rets.std()
        var_daily_99 = -2.326 * rets.std()
        var_95 = var_daily_95 * np.sqrt(trading_days) if trading_days else 0.0
        var_99 = var_daily_99 * np.sqrt(trading_days) if trading_days else 0.0
        
        # CVaR
        if len(downside_returns) > 0:
            cvar_95 = np.mean(downside_returns[downside_returns <= var_daily_95]) if var_daily_95 else downside_returns.mean()
            cvar_99 = np.mean(downside_returns[downside_returns <= var_daily_99]) if var_daily_99 else downside_returns.mean()
        else:
            cvar_95 = 0.0
            cvar_99 = 0.0
        
        return RiskMetrics(
            total_return=total_return,
            annualized_return=annualized_return,
            sharpe_ratio=sharpe_ratio,
            sortino_ratio=sortino_ratio,
            max_drawdown=max_drawdown,
            annualized_volatility=annualized_volatility,
            value_at_risk_95=var_95,
            value_at_risk_99=var_99,
            conditional_var_95=cvar_95,
            conditional_var_99=cvar_99,
            risk_free_rate=self.risk_free_rate,
        )


# Create default instance
default_risk_calculator = RiskCalculator()


def calculate_risk_metrics(
    equity_curve: Union[List[float], np.ndarray, pd.Series],
    risk_free_rate: float = 0.02,
    trading_days: int = 365,
) -> RiskMetrics:
    """Convenience function to calculate risk metrics from equity curve."""
    calc = RiskCalculator(risk_free_rate=risk_free_rate)
    return calc.from_equity_curve(equity_curve, trading_days=trading_days)


def calculate_from_returns(
    returns: Union[List[float], np.ndarray],
    risk_free_rate: float = 0.02,
    trading_days: int = 365,
) -> RiskMetrics:
    """Convenience function to calculate risk metrics from return series."""
    calc = RiskCalculator(risk_free_rate=risk_free_rate)
    return calc.from_returns(returns, trading_days=trading_days)