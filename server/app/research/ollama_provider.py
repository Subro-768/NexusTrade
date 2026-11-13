"""Provider-independent local AI adapter (Ollama).

Does not assume Ollama is installed. No model downloads.
"""
from __future__ import annotations

import json
from typing import Any, Dict, List, Optional

import httpx

from ..core.logging import log


class LocalAIProvider:
    """Abstract-ish interface for local LLM providers."""

    def status(self) -> Dict[str, Any]:
        raise NotImplementedError

    def list_models(self) -> List[str]:
        raise NotImplementedError

    def generate(self, model: str, prompt: str, timeout: float = 30.0) -> str:
        raise NotImplementedError


class OllamaProvider(LocalAIProvider):
    def __init__(self, base_url: str = "http://127.0.0.1:11434"):
        self.base_url = base_url.rstrip("/")

    def status(self) -> Dict[str, Any]:
        try:
            r = httpx.get(self.base_url + "/api/tags", timeout=3.0)
            if r.status_code == 200:
                data = r.json()
                models = [m.get("name") for m in data.get("models", []) if m.get("name")]
                return {"available": True, "running": True, "models": models, "error": None}
            return {"available": True, "running": False, "models": [], "error": f"HTTP {r.status_code}"}
        except Exception as e:
            # Do not return local endpoint details, exception text, or environment data.
            return {"available": False, "running": False, "models": [], "error": "local Ollama service unavailable"}

    def list_models(self) -> List[str]:
        return self.status().get("models", [])

    def generate(self, model: str, prompt: str, timeout: float = 30.0) -> str:
        try:
            r = httpx.post(
                self.base_url + "/api/generate",
                json={"model": model, "prompt": prompt, "stream": False, "format": "json"},
                timeout=timeout,
            )
            r.raise_for_status()
            data = r.json()
            return data.get("response", "")
        except Exception as e:
            log.warning("ollama generation request failed")
            raise

    def is_installed(self) -> bool:
        # Best-effort: check binary via PATH without installing.
        import shutil
        return shutil.which("ollama") is not None


# Singleton-ish default
_default_provider: Optional[OllamaProvider] = None


def get_provider() -> OllamaProvider:
    global _default_provider
    if _default_provider is None:
        _default_provider = OllamaProvider()
    return _default_provider
