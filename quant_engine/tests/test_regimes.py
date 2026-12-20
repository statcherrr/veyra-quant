import numpy as np
import pandas as pd
import pytest

from quant_engine.regimes import ensemble as ens
from quant_engine.regimes.ensemble import MIN_BARS, WARMUP, analyze, detect_regimes


def series(n=1000, seed=1, drift=0.0, vol=0.01):
    rng = np.random.default_rng(seed)
    close = 100 * np.exp(np.cumsum(rng.normal(drift, vol, n)))
    return pd.DataFrame({"date": pd.date_range("2020-01-01", periods=n, freq="D"), "close": close})


def test_vol_rank_is_expanding_and_hand_checkable(monkeypatch):
    monkeypatch.setattr(ens, "VOL_MIN_HISTORY", 3)
    r = ens._vol_rank(np.array([1.0, 2.0, 3.0, 2.0]))
    assert np.isnan(r[0]) and np.isnan(r[1])
    assert r[2] == pytest.approx(1.0)
    assert r[3] == pytest.approx(0.75)


def test_cluster_naming():
    C = np.array([[0.5, 0.1, 0.0], [-0.5, 0.1, 0.0], [0.0, 2.0, 0.0]])
    assert ens._name_clusters(C) == {2: "volatile", 0: "bull", 1: "bear"}


@pytest.mark.parametrize("k", [300, 500, 700])
def test_labels_are_prefix_invariant(k):
    """Cutting off the future must not change any earlier label (no look-ahead)."""
    df = series()
    full = detect_regimes(df)
    part = detect_regimes(df.iloc[:k].reset_index(drop=True))
    for col in ("label", "trend", "kmeans", "vol"):
        assert full[col].tolist()[:k] == part[col].tolist()


def test_warmup_is_unlabelled_and_rest_is_labelled():
    lab = detect_regimes(series(900))["label"].tolist()
    assert all(x is None for x in lab[:WARMUP])
    assert all(x is not None for x in lab[WARMUP:])


def test_trend_detector_direction():
    for drift, expected in ((0.002, "bull"), (-0.002, "bear")):
        df = series(400, seed=3, drift=drift, vol=0.005)
        votes = ens._trend_votes(ens._features(df["close"]))
        assert (votes[150:] == expected).mean() > 0.9


def test_analyze_outputs_are_consistent():
    res = analyze(series(1000), "1d")
    assert res["bars"] == 1000
    assert res["labelled_bars"] == 1000 - WARMUP
    assert sum(s["share"] for s in res["stats"]) == pytest.approx(1.0)
    for row, cnt in zip(res["transitions"]["probs"], res["transitions"]["row_counts"]):
        if cnt > 0:
            assert sum(p for p in row if p is not None) == pytest.approx(1.0)


def test_too_few_bars_is_rejected():
    with pytest.raises(ValueError):
        analyze(series(MIN_BARS - 1), "1d")


def test_deterministic():
    df = series(800)
    assert detect_regimes(df)["label"].tolist() == detect_regimes(df)["label"].tolist()


def test_cluster_naming_four_clusters_has_sideways():
    C = np.array([[0.5, 0.1, 0.0], [-0.5, 0.1, 0.0], [0.0, 2.0, 0.0], [0.05, 0.1, 0.0]])
    assert ens._name_clusters(C) == {2: "volatile", 0: "bull", 1: "bear", 3: "sideways"}
