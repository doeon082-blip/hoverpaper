"""공통 테스트 준비. 설정 파일을 읽지 않고, DB와 파일은 전부 임시 폴더에 만든다."""

import os
from collections.abc import Callable, Iterator
from pathlib import Path

os.environ["HOVERPAPER_ENV_FILE"] = os.devnull

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.config import Settings
from app.main import create_app
from app.repo.base import Repository
from app.repo.sqlite_repo import SqliteRepository
from app.repo.supabase_repo import SupabaseRepository
from tests.fake_supabase import FakeSupabase

LOCAL_URL = "http://127.0.0.1:8000"
MIGRATIONS = Path(__file__).resolve().parents[1] / "migrations"


@pytest.fixture(autouse=True)
def _clean_env(monkeypatch: pytest.MonkeyPatch) -> None:
    """내 컴퓨터의 환경 변수가 테스트 결과를 바꾸지 않게 지운다."""
    for name in list(os.environ):
        if name.lower() in Settings.model_fields:
            monkeypatch.delenv(name)


@pytest.fixture
def settings(tmp_path: Path) -> Settings:
    return Settings(
        llm_provider="fake",
        pdf_parser="pypdfium2",  # 테스트는 모델을 올리지 않는다.
        sqlite_path=str(tmp_path / "test.db"),
        upload_dir=str(tmp_path / "uploads"),
        web_dir=str(tmp_path / "web"),  # 내가 빌드해 둔 화면이 테스트에 끼지 않게.
    )


@pytest.fixture
def sqlite_repo(settings: Settings) -> Iterator[SqliteRepository]:
    """백업·DB 파일처럼 SQLite에만 있는 것을 보는 테스트용."""
    repository = SqliteRepository(settings.database_path)
    yield repository
    repository.close()


@pytest.fixture(params=["sqlite", "supabase"])
def repo(request: pytest.FixtureRequest, settings: Settings) -> Iterator[Repository]:
    """같은 테스트를 두 저장소에 돌린다. Supabase는 스키마 제약을 지키는 가짜 클라이언트."""
    repository: Repository = (
        SqliteRepository(settings.database_path)
        if request.param == "sqlite"
        else SupabaseRepository(FakeSupabase(MIGRATIONS / "supabase"))
    )
    yield repository
    repository.close()


@pytest.fixture
def app(settings: Settings, repo: Repository, tmp_path: Path) -> FastAPI:
    return create_app(settings, repo, report_log=tmp_path / "reported.jsonl")


@pytest.fixture
def make_client(app: FastAPI) -> Callable[..., TestClient]:
    """접속하는 쪽 IP를 바꿔 가며 요청한다(기본은 이 컴퓨터)."""

    def factory(host: str = "127.0.0.1", base_url: str = LOCAL_URL) -> TestClient:
        return TestClient(app, base_url=base_url, client=(host, 50000))

    return factory


@pytest.fixture
def client(make_client: Callable[..., TestClient]) -> TestClient:
    return make_client()
