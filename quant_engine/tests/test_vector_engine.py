import numpy as np
import pandas as pd
import pytest

from quant_engine.backtesting.vector_engine import BacktestSettings, compute_metrics, run_backtest
from quant_engine.strategies.signals import SIGNAL_FUNCS, compute_signals, default_params


def frame(opens, closes=None):
    opens = np.asarray(opens, dtype=float)
    closes = opens + 0.5 if closes is None else np.asarray(closes, dtype=float)
    return pd.DataFrame({
        "date": pd.date_range("2025-01-01", periods=len(opens), freq="D"),
        "open": opens,
        "high": np.maximum(opens, closes) + 0.2,
        "low": np.minimum(opens, closes) - 0.2,
        "close": closes,
    })


def random_walk(n=300, seed=0):
    rng = np.random.default_rng(seed)
    close = 100 * np.exp(np.cumsum(rng.normal(0, 0.01, n)))
    open_ = np.concatenate(([100.0], close[:-1]))
    return pd.DataFrame({
        "date": pd.date_range("2024-01-01", periods=n, freq="D"),
        "open": open_,
        "high": np.maximum(open_, close) * 1.005,
        "low": np.minimum(open_, close) * 0.995,
        "close": close,
    })


OPENS = [10, 11, 12, 13, 14, 15]
SIG = [0, 0, 1, 1, 0, 0]  # decided at close of bar 2 -> fill at open of bar 3; exit decided bar 4 -> fill bar 5


def test_fills_happen_on_next_bar_open():
    res = run_backtest(frame(OPENS), SIG)
    t = res["trades"][0]
    assert (t["entry_bar"], t["exit_bar"]) == (3, 5)
    assert t["entry_price"] == pytest.approx(13.0)
    assert t["exit_price"] == pytest.approx(15.0)
    assert res["metrics"]["final_equity"] == pytest.approx(100_000 * 15 / 13)


def test_commission_both_sides():
    res = run_backtest(frame(OPENS), SIG, BacktestSettings(commission_pct=0.01))
    expected = 100_000 * 15 * (1 - 0.01) / (13 * (1 + 0.01))
    assert res["metrics"]["final_equity"] == pytest.approx(expected)


def test_slippage_both_sides():
    res = run_backtest(frame(OPENS), SIG, BacktestSettings(slippage_pct=0.01))
    t = res["trades"][0]
    assert t["entry_price"] == pytest.approx(13.13)
    assert t["exit_price"] == pytest.approx(14.85)
    assert res["metrics"]["final_equity"] == pytest.approx(100_000 * 14.85 / 13.13)


def test_position_size_keeps_cash_aside():
    res = run_backtest(frame(OPENS), SIG, BacktestSettings(position_size=0.5))
    assert res["metrics"]["final_equity"] == pytest.approx(50_000 + 50_000 / 13 * 15)


def test_flat_signals_do_nothing():
    res = run_backtest(frame(OPENS), [0] * 6)
    assert res["trades"] == []
    assert all(p["equity"] == pytest.approx(100_000) for p in res["equity_curve"])
    assert res["metrics"]["exposure"] == 0


def test_open_position_is_marked_not_closed():
    df = frame(OPENS)
    res = run_backtest(df, [0, 1, 1, 1, 1, 1])
    assert len(res["trades"]) == 1 and res["trades"][0]["open"] is True
    assert res["metrics"]["total_trades"] == 0  # open trades are not counted as closed
    assert res["metrics"]["final_equity"] == pytest.approx(100_000 / 12 * df["close"].iloc[-1])


def test_max_drawdown():
    m, _ = compute_metrics(np.array([120.0, 90.0, 110.0]), 100.0, 252, 0.0)
    assert m["max_drawdown"] == pytest.approx(-0.25)


def test_sharpe_known_value():
    eq = 100 * np.cumprod(1 + np.array([0.02, 0.0, 0.02, 0.0]))
    m, _ = compute_metrics(eq, 100.0, 4, 0.0)
    assert m["sharpe_ratio"] == pytest.approx(1.7320508, rel=1e-6)


def test_sortino_known_value():
    eq = 100 * np.cumprod(1 + np.array([0.02, -0.01, 0.02, -0.01]))
    m, _ = compute_metrics(eq, 100.0, 4, 0.0)
    assert m["sortino_ratio"] == pytest.approx(1.4142136, rel=1e-6)


def test_undefined_ratios_are_none():
    eq = 100 * np.cumprod(1 + np.array([0.01] * 5))
    m, _ = compute_metrics(eq, 100.0, 252, 0.0)
    assert m["sharpe_ratio"] is None and m["sortino_ratio"] is None


@pytest.mark.parametrize("name", list(SIGNAL_FUNCS))
def test_signals_are_prefix_invariant(name):
    """A signal at bar t must not change when future bars are removed (no look-ahead)."""
    df = random_walk()
    full = compute_signals(name, df)
    for k in (80, 150, 250):
        assert np.array_equal(full[:k], compute_signals(name, df.iloc[:k].reset_index(drop=True)))


@pytest.mark.parametrize("name", list(SIGNAL_FUNCS))
def test_equity_is_prefix_invariant(name):
    df = random_walk()
    full = run_backtest(df, compute_signals(name, df), BacktestSettings(commission_pct=0.001))
    for k in (100, 200):
        sub = df.iloc[:k].reset_index(drop=True)
        part = run_backtest(sub, compute_signals(name, sub), BacktestSettings(commission_pct=0.001))
        a = [p["equity"] for p in full["equity_curve"][:k]]
        b = [p["equity"] for p in part["equity_curve"]]
        assert a == pytest.approx(b)


def test_unknown_strategy_and_params_rejected():
    df = random_walk(60)
    with pytest.raises(ValueError):
        compute_signals("nope", df)
    with pytest.raises(ValueError):
        compute_signals("rsi", df, {"bogus": 1})
    assert "period" in default_params("rsi")


def test_bad_settings_rejected():
    with pytest.raises(ValueError):
        run_backtest(frame(OPENS), SIG, BacktestSettings(position_size=0))
