"""Centralized logging setup."""
from __future__ import annotations

import logging
import sys

from .config import LOG_LEVEL


def configure_logging() -> logging.Logger:
    logger = logging.getLogger("nexustrade")
    if logger.handlers:
        return logger
    logger.setLevel(LOG_LEVEL.upper())
    handler = logging.StreamHandler(sys.stdout)
    handler.setFormatter(logging.Formatter(
        "%(asctime)s %(levelname)s %(name)s: %(message)s"
    ))
    logger.addHandler(handler)
    logger.propagate = False
    return logger


log = configure_logging()
