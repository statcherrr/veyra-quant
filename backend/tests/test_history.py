"""Test file for markets history endpoint - reproduces the 500 error."""
import pytest
from fastapi.testclient import TestClient
import sys
import os

sys.path.insert(0, os.path.join(os.path.dirname(__file__), '..'))

from app.main import app


def test_history_endpoint_with_AAPL():
    """Test GET /v1/markets/AAPL/history?interval=1d&range=1mo"""
    client = TestClient(app)
    
    # This should work now that price_bars table exists
    response = client.get('/v1/markets/AAPL/history?interval=1d&range=1mo')
    print(f"Status: {response.status_code}")
    print(f"Response: {response.json()}")
    
    # If the endpoint works, we should get 200 with bars
    # If there's still an issue, we'll see the error
    assert response.status_code in [200, 404, 502], f"Unexpected status: {response.status_code}"