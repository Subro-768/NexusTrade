"""FastAPI application entrypoint."""
from __future__ import annotations

from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi import Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from starlette.exceptions import HTTPException as StarletteHTTPException
from starlette.types import ASGIApp, Message, Receive, Scope, Send

from .core.logging import configure_logging, log
from .core.config import DB_PATH, settings
from .db.database import run_migrations
from .api.routers import (
    health_router, market_router, paper_router, risk_router, research_router,
    alerts_router, sync_router, scheduler_router,
)
from .api.routes import router as v1_router
from .api.skill_router import skill_router
from .paper_trading.models import ApiError

configure_logging()


@asynccontextmanager
async def lifespan(app: FastAPI):
    log.info("starting NexusTrade backend, db=%s", DB_PATH)
    run_migrations()
    # AI not loaded at startup (resource rule)
    yield
    log.info("shutting down")


app = FastAPI(title="NexusTrade Backend", version="0.1.0", lifespan=lifespan)

TRUSTED_UI_ORIGINS = frozenset({
    "http://127.0.0.1:1420",
    "tauri://localhost",
    "http://tauri.localhost",
    "https://tauri.localhost",
})


class RequestBodyLimitMiddleware:
    """Buffer at most 1 MiB of an HTTP request before handing it to FastAPI."""

    def __init__(self, app: ASGIApp, max_bytes: int = 1_048_576):
        self.app = app
        self.max_bytes = max_bytes

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return
        headers = {key.lower(): value for key, value in scope.get("headers", [])}
        content_length = headers.get(b"content-length")
        if content_length:
            try:
                if int(content_length) > self.max_bytes:
                    await self._too_large(scope, send)
                    return
            except ValueError:
                response = JSONResponse(status_code=400, content=ApiError(code="invalid_content_length", message="Invalid request size header").model_dump())
                self._set_security_headers(response)
                await response(scope, receive, send)
                return

        chunks: list[Message] = []
        total = 0
        while True:
            message = await receive()
            if message["type"] == "http.disconnect":
                return
            total += len(message.get("body", b""))
            if total > self.max_bytes:
                await self._too_large(scope, send)
                return
            chunks.append(message)
            if not message.get("more_body", False):
                break

        async def replay() -> Message:
            if chunks:
                return chunks.pop(0)
            return await receive()

        await self.app(scope, replay, send)

    async def _too_large(self, scope: Scope, send: Send) -> None:
        response = JSONResponse(status_code=413, content=ApiError(code="request_too_large", message="Request body exceeds the 1 MiB limit").model_dump())
        self._set_security_headers(response)
        await response(scope, lambda: None, send)

    @staticmethod
    def _set_security_headers(response: JSONResponse) -> None:
        response.headers["X-Content-Type-Options"] = "nosniff"
        response.headers["X-Frame-Options"] = "DENY"
        response.headers["Referrer-Policy"] = "no-referrer"
        response.headers["Permissions-Policy"] = "camera=(), microphone=(), geolocation=()"


app.add_middleware(RequestBodyLimitMiddleware)


class MutationOriginMiddleware:
    """Reject cross-site browser mutations; allow local non-browser clients without Origin."""

    def __init__(self, app: ASGIApp):
        self.app = app

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] == "http" and scope.get("method") in {"POST", "PUT", "PATCH", "DELETE"}:
            origin = next((value.decode("latin-1") for key, value in scope.get("headers", []) if key.lower() == b"origin"), None)
            if origin is not None and origin not in TRUSTED_UI_ORIGINS:
                response = JSONResponse(
                    status_code=403,
                    content=ApiError(code="origin_not_allowed", message="Mutation origin is not allowed").model_dump(),
                )
                RequestBodyLimitMiddleware._set_security_headers(response)
                await response(scope, receive, send)
                return
        await self.app(scope, receive, send)


app.add_middleware(MutationOriginMiddleware)


@app.exception_handler(RequestValidationError)
async def validation_error_handler(request: Request, exc: RequestValidationError):
    details = [f"{'.'.join(str(part) for part in error.get('loc', ())[1:]) or 'request'}: {error.get('msg', 'invalid value')}" for error in exc.errors()]
    body = ApiError(code="validation_error", message="Request validation failed", details=details)
    return JSONResponse(status_code=422, content=body.model_dump(mode="json"))


@app.exception_handler(StarletteHTTPException)
async def http_error_handler(request: Request, exc: StarletteHTTPException):
    detail = exc.detail if isinstance(exc.detail, str) else "Request could not be completed"
    is_order = request.url.path == "/api/v1/paper/orders"
    if exc.status_code == 409:
        code = "idempotency_conflict"
    elif exc.status_code == 404:
        code = "not_found"
    elif exc.status_code == 422 and is_order:
        code = "risk_rejected"
    else:
        code = "http_error"
    body = ApiError(code=code, message=detail, order_status="REJECTED" if is_order and exc.status_code in (409, 422) else None)
    return JSONResponse(status_code=exc.status_code, content=body.model_dump(mode="json"), headers=exc.headers)


@app.exception_handler(Exception)
async def unexpected_error_handler(request: Request, exc: Exception):
    log.error("unhandled request failure (%s)", type(exc).__name__)
    is_order = request.url.path == "/api/v1/paper/orders"
    body = ApiError(code="internal_error", message="The request failed unexpectedly", order_status="FAILED" if is_order else None)
    return JSONResponse(status_code=500, content=body.model_dump(mode="json"))

app.add_middleware(
    CORSMiddleware,
    allow_origins=sorted(TRUSTED_UI_ORIGINS),
    allow_credentials=False,
    allow_methods=["GET", "POST"],
    allow_headers=["Content-Type"],
)


@app.middleware("http")
async def add_security_headers(request: Request, call_next):
    response = await call_next(request)
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["X-Frame-Options"] = "DENY"
    response.headers["Referrer-Policy"] = "no-referrer"
    response.headers["Permissions-Policy"] = "camera=(), microphone=(), geolocation=()"
    return response

app.include_router(health_router)
app.include_router(v1_router)
app.include_router(skill_router)
app.include_router(market_router)
app.include_router(paper_router)
app.include_router(risk_router)
app.include_router(research_router)
app.include_router(alerts_router)
app.include_router(sync_router)
app.include_router(scheduler_router)


if __name__ == "__main__":
    import uvicorn
    uvicorn.run("app.main:app", host=settings.api_host, port=settings.api_port, reload=False)
