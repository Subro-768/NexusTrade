"""Small provider-independent TTL cache with explicit invalidation."""
from __future__ import annotations

from dataclasses import dataclass
from threading import RLock
from time import monotonic
from typing import Generic, TypeVar

T = TypeVar("T")


@dataclass
class CacheEntry(Generic[T]):
    value: T
    stored_at: float


class TTLCache(Generic[T]):
    def __init__(self, ttl_seconds: float, clock=monotonic):
        self.ttl_seconds = ttl_seconds
        self.clock = clock
        self._entries: dict[object, CacheEntry[T]] = {}
        self._lock = RLock()

    def get(self, key: object) -> T | None:
        with self._lock:
            entry = self._entries.get(key)
            if entry is None or self.clock() - entry.stored_at >= self.ttl_seconds:
                return None
            return entry.value

    def peek(self, key: object) -> T | None:
        with self._lock:
            entry = self._entries.get(key)
            return entry.value if entry else None

    def set(self, key: object, value: T) -> None:
        with self._lock:
            self._entries[key] = CacheEntry(value=value, stored_at=self.clock())

    def invalidate(self, key: object | None = None) -> None:
        with self._lock:
            if key is None:
                self._entries.clear()
            else:
                self._entries.pop(key, None)

    def invalidate_where(self, predicate) -> None:
        with self._lock:
            for key in tuple(self._entries):
                if predicate(key):
                    self._entries.pop(key, None)
