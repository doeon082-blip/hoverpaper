"""FastAPI 앱 조립: 설정 → 저장소 → 미들웨어 → 라우트.

`uvicorn app.main:app`은 아래 __getattr__로 앱을 만든다. import만으로는 설정 파일을
읽거나 DB를 만들지 않아서 테스트가 내 데이터를 건드리지 않는다.
"""

import asyncio
import logging
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Any

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from starlette.exceptions import HTTPException

from app.auth.supabase_jwt import SupabaseVerifier
from app.config import BACKEND_DIR, Settings, get_settings
from app.ingest.arxiv_client import ArxivClient
from app.ingest.types import IngestError
from app.llm.base import LLMProvider
from app.llm.fake_provider import FakeProvider
from app.llm.gemini_provider import GeminiProvider
from app.llm.ollama_provider import OllamaProvider
from app.models import AppError
from app.repo.base import Repository
from app.repo.sqlite_repo import SqliteRepository
from app.repo.supabase_repo import SupabaseRepository
from app.routes import (
    analyze,
    devices,
    export,
    health,
    papers,
    study,
    sync,
    terms,
    translate,
    updates,
)
from app.security import NetworkGuard
from app.services.analyze import Analyzer
from app.services.backup import backup_loop
from app.services.explain import ExplainService
from app.services.papers import ArxivSource, PaperService
from app.services.readiness import ReadinessService
from app.services.references import ReferenceService
from app.sync.clock import Clock
from app.webapp import WebApp

logger = logging.getLogger(__name__)

# 입력 처리 오류의 HTTP 상태(docs/spec/23-api.md). 없는 code는 422.
_INGEST_STATUS = {
    "ARXIV_NO_HTML": 404,
    "ARXIV_NOT_FOUND": 404,
    "ARXIV_UNAVAILABLE": 502,
    "TOO_LARGE": 413,
}


def _error(status: int, code: str, message: str) -> JSONResponse:
    return JSONResponse({"detail": {"code": code, "message": message}}, status_code=status)


async def _app_error(_: Request, error: Exception) -> JSONResponse:
    assert isinstance(error, AppError)
    return _error(error.status, error.code, error.message)


async def _ingest_error(_: Request, error: Exception) -> JSONResponse:
    assert isinstance(error, IngestError)
    return _error(_INGEST_STATUS.get(error.code, 422), error.code, error.message)


async def _validation_error(_: Request, error: Exception) -> JSONResponse:
    assert isinstance(error, RequestValidationError)
    fields = ", ".join(str(e["loc"][-1]) for e in error.errors())
    return _error(422, "INVALID_INPUT", f"입력 값을 확인해 주세요: {fields}")


async def _http_error(_: Request, error: Exception) -> JSONResponse:
    assert isinstance(error, HTTPException)
    code = "NOT_FOUND" if error.status_code == 404 else "HTTP_ERROR"
    return _error(error.status_code, code, str(error.detail))


def build_repo(settings: Settings) -> Repository:
    if settings.app_mode == "supabase":
        return SupabaseRepository.connect(settings.supabase_url, settings.supabase_service_role_key)
    return SqliteRepository(settings.database_path)


def build_llm(settings: Settings) -> LLMProvider:
    if settings.llm_provider == "fake":
        return FakeProvider()
    if settings.llm_provider == "gemini":
        return GeminiProvider(settings.gemini_api_key, settings.gemini_model)
    return OllamaProvider(settings.ollama_base_url, settings.ollama_model)


def create_app(
    settings: Settings | None = None,
    repo: Repository | None = None,
    arxiv: ArxivSource | None = None,
    llm: LLMProvider | None = None,
    report_log: Path | None = None,
    verifier: SupabaseVerifier | None = None,
) -> FastAPI:
    settings = settings or get_settings()

    @asynccontextmanager
    async def lifespan(app: FastAPI) -> AsyncIterator[None]:
        task = None
        if isinstance(app.state.repo, SqliteRepository):
            task = asyncio.create_task(backup_loop(app.state.repo, settings.backups_path))
        yield
        if task is not None:
            task.cancel()
        app.state.repo.close()

    # 클라우드 모드는 공개 주소에 놓이므로 API 문서 화면을 열지 않는다.
    cloud = settings.app_mode == "supabase"
    app = FastAPI(
        title="HoverPaper",
        version="0.1.0",
        lifespan=lifespan,
        docs_url=None if cloud else "/docs",
        redoc_url=None if cloud else "/redoc",
        openapi_url=None if cloud else "/openapi.json",
    )
    app.state.settings = settings
    if cloud:
        app.state.verifier = verifier or SupabaseVerifier(
            settings.supabase_url, settings.supabase_publishable_key, settings.allowed_email
        )
    app.state.repo = repo or build_repo(settings)
    app.state.llm = llm or build_llm(settings)
    app.state.clock = Clock("server")
    app.state.papers = PaperService(app.state.repo, arxiv or ArxivClient(), settings)
    load_body = app.state.papers.with_body
    app.state.analyzer = Analyzer(
        app.state.repo,
        app.state.llm,
        settings.daily_llm_limit,
        report_log or BACKEND_DIR / "eval" / "reported.jsonl",
        app.state.clock,
        load_body,
    )
    app.state.readiness = ReadinessService(
        app.state.repo, app.state.llm, settings.daily_llm_limit, load_body
    )
    app.state.references = ReferenceService(app.state.repo)
    app.state.explain = ExplainService(
        app.state.repo, app.state.llm, settings.daily_llm_limit, load_body
    )

    # 나중에 더한 것이 바깥에서 먼저 돈다. CORS가 바깥이어야 거절 응답에도 헤더가 붙고,
    # 화면 파일도 NetworkGuard를 거쳐야 '다른 기기 연결'이 꺼졌을 때 밖에서 못 본다.
    app.add_middleware(WebApp, folder=settings.web_path)
    app.add_middleware(NetworkGuard)
    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origin_list,
        allow_methods=["*"],
        allow_headers=["*"],
    )
    app.add_exception_handler(AppError, _app_error)
    app.add_exception_handler(IngestError, _ingest_error)
    app.add_exception_handler(RequestValidationError, _validation_error)
    app.add_exception_handler(HTTPException, _http_error)

    app.include_router(health.router)
    app.include_router(devices.router)
    app.include_router(papers.router)
    app.include_router(analyze.router)
    app.include_router(terms.router)
    app.include_router(sync.router)
    app.include_router(translate.router)
    app.include_router(export.router)
    app.include_router(updates.router)
    app.include_router(study.router)
    return app


_app: FastAPI | None = None


def __getattr__(name: str) -> Any:
    global _app
    if name == "app":
        if _app is None:
            _app = create_app()
        return _app
    raise AttributeError(name)
