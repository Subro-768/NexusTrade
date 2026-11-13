"""Compatibility exports for the canonical provider contract and quote model."""
from .models import Quote
from .provider import MarketDataProvider

__all__ = ["MarketDataProvider", "Quote"]
