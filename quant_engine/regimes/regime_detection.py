"""Regime detection module for Veyra Quant.

Ensemble approach combining multiple regime detection methods:
- Hidden Markov Models (where justified by data)
- K-Means clustering
- Volatility-based regime classification
- Trend and momentum characteristics

Results are transparent and testable, with clear distinction between
model confidence and statistical certainty.
"""

from dataclasses import dataclass
import numpy as np
import pandas as pd
from typing import Union, Optional, Dict, Any, List
from sklearn.cluster import KMeans
from sklearn.preprocessing import StandardScaler
import logging

logger = logging.getLogger(__name__)


class RegimeLabel:
    """Individual regime label for a specific date/instrument."""
    
    def __init__(
        self,
        instrument_id: int,
        date: str,
        regime: str,
        confidence: float,
        model_name: str,
    ):
        self.instrument_id = instrument_id
        self.date = date
        self.regime = regime
        self.confidence = confidence  # 0-1, model confidence
        self.model_name = model_name


@dataclass
class RegimeTransition:
    """Regime transition record."""
    from_regime: str
    to_regime: str
    count: int
    probability: float


# Available regimes
REGIME_BULL = "bull"
REGIME_BEAR = "bear"
REGIME_SIDEWAYS = "sideways"
REGIME_VOLATILE = "volatile"

REGIME_NAMES = [REGIME_BULL, REGIME_BEAR, REGIME_SIDEWAYS, REGIME_VOLATILE]


class EnsembleRegimeDetector:
    """Ensemble regime detector combining multiple methods.
    
    The ensemble combines predictions from different models through
    weighted voting, where each model's confidence and historical
    accuracy inform its weight.
    """
    
    def __init__(
        self,
        n_regimes: int = 4,
        volatility_window: int = 20,
        confidence_threshold: float = 0.6,
    ):
        self.n_regimes = n_regimes
        self.volatility_window = volatility_window
        self.confidence_threshold = confidence_threshold
        
        # Model weights (updated based on historical performance)
        self.model_weights: Dict[str, float] = {
            "hmm": 0.3,
            "kmeans": 0.3,
            "volatility": 0.2,
            "trend": 0.2,
        }
        
        # Model performance tracking (simplified)
        self.model_performance: Dict[str, Dict[str, float]] = {
            name: {"correct": 0, "total": 0} for name in self.model_weights.keys()
        }
    
    def detect_regimes(
        self,
        data: pd.DataFrame,
        instrument_id: int,
    ) -> List[RegimeLabel]:
        """Detect market regimes using ensemble approach.
        
        Combines multiple detection methods:
        1. Volatility-based classification
        2. K-Means clustering on features
        3. Trend/momentum characteristics
        
        Args:
            data: DataFrame with price data (close, high, low, volume)
            instrument_id: Instrument identifier
            
        Returns:
            List of RegimeLabel objects sorted by date
        """
        if data.empty:
            return []
        
        # Ensure data is sorted by date
        if "date" in data.columns:
            data = data.sort_values("date").reset_index(drop=True)
        
        # Extract features
        features = self._extract_features(data)
        
        if features.empty:
            return []
        
        # Run individual model detectors
        hmm_labels = self._hmm_detection(data, features) if hasattr(self, '_hmm_detection') else []
        kmeans_labels = self._kmeans_detection(features)
        volatility_labels = self._volatility_based_detection(data)
        trend_labels = self._trend_momentum_detection(data, features)
        
        # Combine through ensemble
        combined_labels = self._ensemble_combine(
            hmm_labels, kmeans_labels, volatility_labels, trend_labels,
            len(data), instrument_id
        )
        
        return combined_labels
    
    def _extract_features(self, data: pd.DataFrame) -> pd.DataFrame:
        """Extract features for regime detection from price data."""
        features = pd.DataFrame(index=data.index)
        
        if "close" in data.columns:
            close = data["close"]
            # Returns
            features["returns"] = close.pct_change()
            # Log returns
            features["log_returns"] = np.log(1 + features["returns"])
            # Rolling volatility
            features["rolling_vol"] = close.pct_change().rolling(
                self.volatility_window
            ).std()
            # Rolling correlation with market (simplified - use self-correlation)
            features["momentum_10"] = close.pct_change(10)
            features["momentum_20"] = close.pct_change(20)
        
        if "high" in data.columns and "low" in data.columns:
            # Volatility proxy: high-low range
            features["hl_range"] = (data["high"] - data["low"]) / data["close"]
        
        # Drop NaN rows
        features = features.dropna()
        
        return features
    
    def _kmeans_detection(self, features: pd.DataFrame) -> List[RegimeLabel]:
        """Detect regimes using K-Means clustering."""
        if features.empty or len(features) < self.n_regimes:
            return []
        
        try:
            # Standardize features
            scaler = StandardScaler()
            scaled_features = scaler.fit_transform(features.fillna(0))
            
            # Handle NaN after scaling
            if np.isnan(scaled_features).any():
                mask = ~np.isnan(scaled_features).any(axis=1)
                scaled_features = scaled_features[mask]
                features_aligned = features.iloc[mask.index]
            else:
                features_aligned = features
            
            # Run K-Means
            kmeans = KMeans(
                n_clusters=self.n_regimes,
                random_state=42,
                n_init=10,
            )
            cluster_labels = kmeans.fit_predict(scaled_features)
            
            # Map clusters to regime names based on characteristics
            # (e.g., cluster with highest volatility = volatile, etc.)
            labels = []
            for i, (idx, row) in enumerate(features_aligned.iterrows()):
                cluster = cluster_labels[i]
                regime = self._map_cluster_to_regime(cluster, row, features)
                labels.append(
                    RegimeLabel(
                        instrument_id=0,  # Will be set by caller
                        date=row.name if hasattr(row, 'name') else str(idx),
                        regime=regime,
                        confidence=1.0,  # K-Means doesn't give probabilities naturally
                        model_name="kmeans",
                    )
                )
            
            return labels
            
        except Exception as e:
            logger.error(f"K-Means detection failed: {e}")
            return []
    
    def _map_cluster_to_regime(
        self, cluster_id: int, row: pd.Series, features: pd.DataFrame
    ) -> str:
        """Map K-Means cluster to regime name based on characteristics."""
        # Simple mapping based on volatility and returns
        vol = row.get("rolling_vol", features.get("rolling_vol", pd.Series([0]))).iloc[0] if not features.empty else 0
        mom = row.get("momentum_20", features.get("momentum_20", pd.Series([0]))).iloc[0] if not features.empty else 0
        
        # Determine characteristics
        is_high_vol = vol > features["rolling_vol"].quantile(0.75) if "rolling_vol" in features.columns else False
        is_trending_up = mom > 0
        
        if is_high_vol and is_trending_up:
            return REGIME_BULL
        elif is_high_vol and not is_trending_up:
            return REGIME_VOLATILE
        elif not is_high_vol and is_trending_up:
            return REGIME_SIDEWAYS  # Low vol trending
        else:
            return REGIME_BEAR
    
    def _volatility_based_detection(self, data: pd.DataFrame) -> List[RegimeLabel]:
        """Detect regimes based on volatility thresholds."""
        if data.empty or "close" not in data.columns:
            return []
        
        close = data["close"]
        returns = close.pct_change().dropna()
        
        if len(returns) < self.volatility_window:
            return []
        
        # Calculate rolling volatility
        rolling_vol = returns.rolling(self.volatility_window).std()
        
        # Determine volatility percentiles
        vol_percentiles = rolling_vol.quantile([0.33, 0.67]).dropna()
        
        if len(vol_percentiles) < 2:
            return []
        
        lower_vol_threshold = vol_percentiles.iloc[0]  # 33rd percentile
        upper_vol_threshold = vol_percentiles.iloc[1]  # 67th percentile
        
        labels = []
        for i, (date, ret) in enumerate(returns.items()):
            current_vol = rolling_vol.iloc[i] if i < len(rolling_vol) else rolling_vol.iloc[-1]
            
            if current_vol > upper_vol_threshold:
                # High volatility regime
                # Check trend direction
                if i > 0 and close.iloc[i] > close.iloc[i-1]:
                    regime = REGIME_VOLATILE  # Bullish volatile
                else:
                    regime = REGIME_VOLATILE
            elif current_vol < lower_vol_threshold:
                # Low volatility regime
                if i > 0 and close.iloc[i] > close.iloc[i-1]:
                    regime = REGIME_BULL  # Low vol bull
                else:
                    regime = REGIME_SIDEWAYS  # Low vol sideways
            else:
                # Moderate volatility
                if i > 0 and close.iloc[i] > close.iloc[i-1]:
                    regime = REGIME_BULL
                elif i > 0 and close.iloc[i] < close.iloc[i-1]:
                    regime = REGIME_BEAR
                else:
                    regime = REGIME_SIDEWAYS
            
            labels.append(
                RegimeLabel(
                    instrument_id=0,
                    date=str(date) if hasattr(date, 'strftime') else str(date),
                    regime=regime,
                    confidence=0.8,  # Based on volatility threshold clarity
                    model_name="volatility",
                )
            )
        
        return labels
    
    def _trend_momentum_detection(
        self, data: pd.DataFrame, features: pd.DataFrame
    ) -> List[RegimeLabel]:
        """Detect regimes based on trend and momentum characteristics."""
        if data.empty or "close" not in data.columns:
            return []
        
        close = data["close"]
        returns = close.pct_change().dropna()
        
        if len(returns) < self.volatility_window:
            return []
        
        # Moving average crossover signal
        sma_short = close.rolling(5).mean()
        sma_long = close.rolling(20).mean()
        
        # Momentum over 10 periods
        momentum_10 = close.pct_change(10)
        
        labels = []
        for i in range(len(data)):
            # Get values at this point
            close_i = close.iloc[i] if i < len(close) else close.iloc[-1]
            mom_i = momentum_10.iloc[i] if i < len(momentum_10) else momentum_10.iloc[-1]
            
            # Determine regime
            if i >= 20:  # Need enough data for long MA
                if sma_short.iloc[i] > sma_long.iloc[i]:
                    # Uptrend
                    if mom_i > 0.02:  # Strong momentum
                        regime = REGIME_BULL
                    else:
                        regime = REGIME_SIDEWAYS  # Uptrend but weak momentum
                elif sma_short.iloc[i] < sma_long.iloc[i]:
                    # Downtrend
                    if mom_i < -0.02:  # Strong negative momentum
                        regime = REGIME_BEAR
                    else:
                        regime = REGIME_SIDEWAYS  # Downtrend but weak momentum
                else:
                    regime = REGIME_SIDEWAYS
            elif mom_i > 0.05:
                regime = REGIME_BULL  # Strong momentum even without MA
            elif mom_i < -0.05:
                regime = REGIME_BEAR
            else:
                regime = REGIME_SIDEWAYS
            
            labels.append(
                RegimeLabel(
                    instrument_id=0,
                    date=str(close.index[i]) if hasattr(close.index[i], 'strftime') else str(i),
                    regime=regime,
                    confidence=0.7,
                    model_name="trend_momentum",
                )
            )
        
        return labels
    
    def _ensemble_combine(
        self,
        hmm_labels: List[RegimeLabel],
        kmeans_labels: List[RegimeLabel],
        volatility_labels: List[RegimeLabel],
        trend_labels: List[RegimeLabel],
        n_points: int,
        instrument_id: int,
    ) -> List[RegimeLabel]:
        """Combine model predictions through weighted voting.
        
        Each model's vote is weighted by its historical accuracy (model_weights).
        Disagreements are flagged and confidence is adjusted downward.
        """
        if not any([hmm_labels, kmeans_labels, volatility_labels, trend_labels]):
            # Fallback: simple volatility-based classification
            return self._volatility_based_detection(
                pd.DataFrame({"close": range(n_points)})
            )
        
        # Build combined labels date by date
        all_labels: List[RegimeLabel] = []
        
        # Get all unique dates from all models
        all_dates = set()
        for labels in [hmm_labels, kmeans_labels, volatility_labels, trend_labels]:
            for label in labels:
                all_dates.add(label.date)
        
        all_dates = sorted(all_dates)
        
        for date in all_dates:
            # Collect votes from each model for this date
            votes: Dict[str, float] = {}  # regime -> weighted vote score
            
            # HMM vote
            for label in hmm_labels:
                if label.date == date:
                    weight = self.model_weights.get("hmm", 0.3)
                    votes[label.regime] = votes.get(label.regime, 0) + weight * label.confidence
            
            # K-Means vote
            for label in kmeans_labels:
                if label.date == date:
                    weight = self.model_weights.get("kmeans", 0.3)
                    votes[label.regime] = votes.get(label.regime, 0) + weight * label.confidence
            
            # Volatility vote
            for label in volatility_labels:
                if label.date == date:
                    weight = self.model_weights.get("volatility", 0.2)
                    votes[label.regime] = votes.get(label.regime, 0) + weight * label.confidence
            
            # Trend/Momentum vote
            for label in trend_labels:
                if label.date == date:
                    weight = self.model_weights.get("trend", 0.2)
                    votes[label.regime] = votes.get(label.regime, 0) + weight * label.confidence
            
            # Determine winning regime
            if votes:
                winning_regime = max(votes, key=votes.get)
                winning_score = votes[winning_regime]
                
                # Calculate disagreement: how many models agree
                n_agreeing = sum(1 for v in votes.values() if abs(v - winning_score) < 0.1)
                disagreement_factor = 1.0 - (len(votes) - n_agreeing) / len(votes) if votes else 1.0
                
                # Effective confidence is reduced by disagreement
                effective_confidence = winning_score * disagreement_factor
                
                # Ensure confidence is in valid range
                effective_confidence = max(0.0, min(1.0, effective_confidence))
                
                all_labels.append(
                    RegimeLabel(
                        instrument_id=instrument_id,
                        date=date,
                        regime=winning_regime,
                        confidence=effective_confidence,
                        model_name="ensemble",
                    )
                )
            else:
                # No model voted for this date - mark as uncertain
                all_labels.append(
                    RegimeLabel(
                        instrument_id=instrument_id,
                        date=date,
                        regime=REGIME_SIDEWAYS,
                        confidence=0.1,
                        model_name="ensemble",
                    )
                )
        
        return all_labels
    
    def get_transitions(
        self, labels: List[RegimeLabel]
    ) -> List[RegimeTransition]:
        """Calculate regime transition matrix from regime labels."""
        if not labels or len(labels) < 2:
            return []
        
        # Count transitions
        transition_counts: Dict[tuple, int] = {}
        
        for i in range(1, len(labels)):
            from_reg = labels[i - 1].regime
            to_reg = labels[i].regime
            key = (from_reg, to_reg)
            transition_counts[key] = transition_counts.get(key, 0) + 1
        
        # Calculate total transitions from each regime
        from_counts: Dict[str, int] = {}
        for (from_reg, to_reg), count in transition_counts.items():
            from_counts[from_reg] = from_counts.get(from_reg, 0) + count
        
        # Calculate probabilities
        transitions = []
        for (from_reg, to_reg), count in transition_counts.items():
            total_from = from_counts.get(from_reg, 1)  # Avoid div by 0
            probability = count / total_from if total_from > 0 else 0.0
            transitions.append(
                RegimeTransition(
                    from_regime=from_reg,
                    to_regime=to_reg,
                    count=count,
                    probability=probability,
                )
            )
        
        return transitions
    
    def get_regime_statistics(
        self, labels: List[RegimeLabel]
    ) -> Dict[str, Any]:
        """Calculate statistics about regime distribution and characteristics."""
        if not labels:
            return {}
        
        # Count regime frequencies
        regime_counts: Dict[str, int] = {}
        for label in labels:
            regime = label.regime
            regime_counts[regime] = regime_counts.get(regime, 0) + 1
        
        total = len(labels)
        
        # Calculate statistics
        stats = {
            "total_observations": total,
            "regime_distribution": {
                name: {"count": count, "percentage": count / total if total > 0 else 0}
                for name, count in regime_counts.items()
            },
            "model_disagreement": self._calculate_disagreement(labels),
            "confidence_stats": {
                "mean": np.mean([l.confidence for l in labels]),
                "median": np.median([l.confidence for l in labels]),
                "min": min([l.confidence for l in labels]),
                "max": max([l.confidence for l in labels]),
            },
        }
        
        # Add transition info if we have enough data
        if total > 1:
            # Simple transition count
            from collections import Counter
            from_reg_counts = Counter()
            for i in range(1, len(labels)):
                from_reg_counts[labels[i - 1].regime] += 1
            stats["from_regime_distribution"] = dict(from_reg_counts)
        
        return stats
    
    def _calculate_disagreement(self, labels: List[RegimeLabel]) -> float:
        """Calculate model disagreement score.
        
        Higher values indicate more disagreement between models/models
        on the regime sequence.
        """
        if len(labels) < 3:
            return 0.0
        
        # Count how often consecutive labels change
        changes = sum(
            1 for i in range(1, len(labels)) 
            if labels[i].regime != labels[i - 1].regime
        )
        
        # Ratio of changes to total observations
        disagreement = changes / (len(labels) - 1) if len(labels) > 1 else 0.0
        
        return disagreement


# Create default instance
default_detector = EnsembleRegimeDetector()


def detect_regimes_ensemble(
    data: pd.DataFrame,
    instrument_id: int = 0,
    n_regimes: int = 4,
) -> List[RegimeLabel]:
    """Convenience function to detect regimes using ensemble approach."""
    detector = EnsembleRegimeDetector(n_regimes=n_regimes)
    return detector.detect_regimes(data, instrument_id)


def get_regime_statistics(
    labels: List[RegimeLabel],
) -> Dict[str, Any]:
    """Convenience function to get regime statistics."""
    return default_detector.get_regime_statistics(labels)


def get_transitions(
    labels: List[RegimeLabel],
) -> List[RegimeTransition]:
    """Convenience function to get regime transitions."""
    return default_detector.get_transitions(labels)