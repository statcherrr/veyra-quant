"""Regression tests for idempotent built-in strategy seeding."""

from app.api.v1.backtesting import ensure_builtin_strategies
from quant_engine.strategies.signals import SIGNAL_FUNCS, default_params


class _Scalars:
    def __init__(self, values):
        self._values = values

    def all(self):
        return list(self._values)


class _Result:
    def __init__(self, values):
        self._values = values

    def scalars(self):
        return _Scalars(self._values)


class _FakeDB:
    def __init__(self):
        self.names = set()
        self.added = []
        self.commit_count = 0

    def execute(self, _statement):
        return _Result(self.names)

    def add(self, strategy):
        self.added.append(strategy)
        self.names.add(strategy.name)

    def commit(self):
        self.commit_count += 1


def test_seeds_every_engine_strategy_with_default_parameters():
    db = _FakeDB()

    ensure_builtin_strategies(db)

    assert {s.name for s in db.added} == set(SIGNAL_FUNCS)
    assert len(db.added) == len(SIGNAL_FUNCS)
    assert db.commit_count == 1
    for strategy in db.added:
        assert strategy.strategy_type == strategy.name
        assert strategy.parameters == default_params(strategy.name)


def test_seeding_is_idempotent():
    db = _FakeDB()

    ensure_builtin_strategies(db)
    ensure_builtin_strategies(db)

    assert len(db.added) == len(SIGNAL_FUNCS)
    assert db.commit_count == 1
