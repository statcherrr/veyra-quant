"""Regression tests for Yahoo Finance instrument-type resolution."""

from app.api.v1.markets import resolve_asset_class


def test_prefers_chart_history_metadata_when_info_is_empty():
    quote_type, asset_class = resolve_asset_class(
        {"instrumentType": "EQUITY"},
        {},
    )
    assert quote_type == "EQUITY"
    assert asset_class == "equity"


def test_supports_all_provider_asset_types():
    cases = {
        "EQUITY": "equity",
        "ETF": "etf",
        "CURRENCY": "forex",
        "CRYPTOCURRENCY": "crypto",
        "FUTURE": "commodity",
        "INDEX": "index",
        "MUTUALFUND": "fund",
    }
    for quote_type, expected in cases.items():
        assert resolve_asset_class({"instrumentType": quote_type}, {}) == (
            quote_type,
            expected,
        )


def test_falls_back_to_quote_summary_info():
    assert resolve_asset_class({}, {"quoteType": "ETF"}) == ("ETF", "etf")


def test_unknown_type_remains_unclassified():
    assert resolve_asset_class({}, {}) == ("", None)
