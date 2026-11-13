from typing import Protocol


class LocalResearchAdapter(Protocol):
    async def analyze(self, evidence: dict) -> dict: ...


class LlamaCppAdapter:
    """Lazy adapter seam. No model is downloaded or loaded by NexusTrade."""

    def __init__(self, endpoint: str | None = None):
        self.endpoint = endpoint

    async def analyze(self, evidence: dict) -> dict:
        raise RuntimeError("Local AI is not configured; research remains available without AI")
