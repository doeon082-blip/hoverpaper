"""클라우드 모드(APP_MODE=supabase) 전체 흐름. 진짜 토큰 확인, uuid까지 검사하는 가짜 DB."""

from collections.abc import Iterator
from pathlib import Path

import httpx
import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.auth.supabase_jwt import SupabaseVerifier
from app.config import Settings
from app.main import create_app
from app.repo.supabase_repo import SupabaseRepository
from tests.conftest import MIGRATIONS
from tests.fake_supabase import FakeSupabase
from tests.pdf_factory import paper_pdf
from tests.test_supabase_auth import EMAIL, URL, Keys, Server, public_keys, token

BASE = "https://api.example.com"


@pytest.fixture
def cloud(tmp_path: Path) -> Settings:
    return Settings(
        app_mode="supabase",
        llm_provider="fake",
        pdf_parser="pypdfium2",
        supabase_url=URL,
        supabase_service_role_key="service-role",
        supabase_publishable_key="publishable",
        allowed_email=EMAIL,
        sqlite_path=str(tmp_path / "data" / "unused.db"),
        upload_dir=str(tmp_path / "data" / "uploads"),
        web_dir=str(tmp_path / "web"),
    )


@pytest.fixture
def store() -> Iterator[SupabaseRepository]:
    yield SupabaseRepository(FakeSupabase(MIGRATIONS / "supabase", strict_users=True))


@pytest.fixture
def cloud_app(cloud: Settings, store: SupabaseRepository, tmp_path: Path) -> FastAPI:
    server = Server()
    verifier = SupabaseVerifier(
        URL,
        "publishable",
        EMAIL,
        jwks=Keys(public_keys()),
        http=httpx.Client(transport=httpx.MockTransport(server)),
    )
    return create_app(cloud, store, report_log=tmp_path / "reported.jsonl", verifier=verifier)


def _client(app: FastAPI, bearer: str = "", host: str = "203.0.113.9") -> TestClient:
    headers = {"Authorization": f"Bearer {bearer}"} if bearer else {}
    return TestClient(app, base_url=BASE, client=(host, 40000), headers=headers)


def test_everything_needs_a_login(cloud_app: FastAPI) -> None:
    stranger = _client(cloud_app)
    for method, path in [("get", "/papers"), ("get", "/sync/pull"), ("get", "/export")]:
        assert getattr(stranger, method)(path).status_code == 401, path
    assert stranger.post("/translate", json={"text": "hello"}).status_code == 401
    assert stranger.get("/health").json()["mode"] == "supabase"
    someone = _client(cloud_app, token(email="other@example.com"))
    assert someone.get("/papers").status_code == 403
    assert _client(cloud_app, token()).get("/papers").status_code == 200


@pytest.mark.parametrize("host", ["203.0.113.9", "127.0.0.1"])
def test_local_only_features_are_closed(cloud_app: FastAPI, host: str) -> None:
    """같은 기계의 프록시를 거쳐 '이 컴퓨터'처럼 보여도 기기 연결은 열지 않는다."""
    client = TestClient(cloud_app, base_url="http://localhost:8000", client=(host, 40000))
    for method, path in [
        ("post", "/devices/pairing-code"),
        ("get", "/devices"),
        ("delete", "/devices/x"),
        ("get", "/remote-access"),
    ]:
        assert getattr(client, method)(path).status_code == 403, path
    assert client.post("/pair", json={"code": "000000"}).status_code == 403
    for path in ["/docs", "/redoc", "/openapi.json"]:
        assert client.get(path).status_code == 404, path


def test_a_whole_study_session(cloud_app: FastAPI) -> None:
    """올리기부터 가져오기까지. 사용자 ID가 uuid인 진짜 모양으로 모든 표를 거친다."""
    client = _client(cloud_app, token())

    def ok(response: httpx.Response) -> dict:
        assert response.status_code == 200, f"{response.request.url}: {response.text}"
        return response.json()

    paper = ok(client.post("/papers/upload", files={"file": ("a.pdf", paper_pdf())}))
    paper_id = paper["id"]
    assert ok(client.get(f"/papers/{paper_id}"))["sections"]
    assert [p["id"] for p in ok(client.get("/papers"))] == [paper_id]

    analysis = ok(client.post(f"/papers/{paper_id}/sections/0/analyze"))
    term = analysis["terms"][0]["term"]
    ok(client.get(f"/papers/{paper_id}/sections/0/analysis"))
    ok(client.put("/terms/state", json={"term": term, "kind": "term", "state": "fuzzy"}))
    ok(client.get("/terms/vocab"))
    ok(client.get("/study/due"))
    ok(client.post("/study/review", json={"term": term, "kind": "term", "grade": "good"}))
    ok(client.get("/study/quiz"))
    ok(client.get("/study/stats"))
    ok(client.get("/study/phrases"))
    ok(client.get(f"/papers/{paper_id}/readiness"))
    ok(client.post(f"/papers/{paper_id}/sections/0/explain", json={"answer": "x" * 30}))
    ok(client.post("/reports", json={"paper_id": paper_id, "idx": 0, "term": term}))

    note = {
        "id": "0190a000-0000-7000-8000-000000000001",
        "paper_id": paper_id,
        "page": 0,
        "kind": "note",
        "geometry": {"x": 0.1, "y": 0.1, "text": "중요한 부분"},
        "updated_at": "1800000000000-0000-d",
        "device_id": "d",
    }
    stamp = {"updated_at": "1800000000000-0000-d", "device_id": "d"}
    changes = [
        {"table": "annotations", "row": note},
        {
            "table": "reading_progress",
            "row": {
                "id": "r",
                "paper_id": paper_id,
                "section_idx": 0,
                "read_at": "2026-12-24",
                **stamp,
            },
        },
        {"table": "reading_position", "row": {"id": "q", "paper_id": paper_id, "page": 1, **stamp}},
        {"table": "phrases", "row": {"id": "f", "phrase": "in turn", **stamp}},
    ]
    pushed = ok(client.post("/sync/push", json={"device_id": "d", "changes": changes}))
    assert pushed == {"applied": 4, "rejected": []}
    pulled = ok(client.get("/sync/pull"))
    assert {c["table"] for c in pulled["changes"]} == {
        "annotations",
        "reading_progress",
        "reading_position",
        "phrases",
        "user_term_states",
        "review_log",
    }
    assert ok(client.get("/papers"))[0]["read_count"] == 1
    assert ok(client.get("/search", params={"q": "중요한"}))

    markdown = client.get(f"/papers/{paper_id}/export", params={"format": "md"})
    assert markdown.status_code == 200 and "중요한 부분" in markdown.text
    exported = ok(client.get("/export", params={"format": "json"}))
    assert ok(client.post("/import", json=exported))["papers"] == 1
    assert client.delete(f"/papers/{paper_id}").status_code == 204
    assert ok(client.get("/papers")) == []
    assert client.get("/papers/not-a-uuid").status_code == 404
