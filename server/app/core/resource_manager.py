"""Operating mode (Off/Hybrid/Dedicated) management.

AI inference is never loaded at startup. Modes are configurable and stoppable.
"""
from __future__ import annotations

import threading
from typing import Optional

from .config import ResourceMode, DEFAULT_MODE
from .logging import log


class ResourceManager:
    def __init__(self) -> None:
        self._mode: ResourceMode = DEFAULT_MODE
        self._lock = threading.Lock()
        self._ai_loaded = False
        self._stop_requested = False

    @property
    def mode(self) -> ResourceMode:
        with self._lock:
            return self._mode

    def set_mode(self, mode: ResourceMode) -> None:
        with self._lock:
            self._mode = mode
            self._stop_requested = False
        log.info("resource mode set to %s", mode)

    def request_stop(self) -> None:
        with self._lock:
            self._stop_requested = True
        log.info("stop requested")

    @property
    def stop_requested(self) -> bool:
        return self._stop_requested

    def ai_loaded(self) -> bool:
        return self._ai_loaded

    def load_ai(self) -> bool:
        # Lazy: only load when explicitly requested and mode allows.
        if self.mode == "off":
            log.info("AI load refused: mode off")
            return False
        self._ai_loaded = True
        log.info("AI marked loaded")
        return True

    def unload_ai(self) -> None:
        self._ai_loaded = False
        log.info("AI unloaded")

    def memory_pressure(self) -> bool:
        try:
            import psutil
            vm = psutil.virtual_memory()
            return vm.percent > 85
        except Exception:
            return False

    def can_run_analysis(self) -> bool:
        if self.mode == "off":
            return False
        if self.mode == "hybrid" and self.memory_pressure():
            log.info("hybrid mode paused due to memory pressure")
            return False
        if self._stop_requested:
            return False
        return True


resource_manager = ResourceManager()
