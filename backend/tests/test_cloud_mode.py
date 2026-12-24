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
from app.repo.sqlite_repo import SqliteRepository
from app.repo.supabase_repo import SupabaseRepository
from tests.conftest import MIGRATIONS
from tests.fake_supabase import FakeSupabase
from tests.pdf_factory import paper_pdf
from tests.test_papers_api import SAMPLE, FakeArxiv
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


# ---- 라이선스: 클라우드에는 CC 본문만 저장하고, PDF 파일은 남기지 않는다 ----
CC_LINK = b"creativecommons.org/licenses/by/4.0/"
CLOSED = SAMPLE.replace(CC_LINK, b"arxiv.org/licenses/nonexclusive/")
ADD = {"url": "https://arxiv.org/abs/2106.09685"}


def _cloud_with(
    cloud: Settings, store: SupabaseRepository, arxiv: FakeArxiv, tmp_path: Path
) -> TestClient:
    server = Server()
    verifier = SupabaseVerifier(
        URL,
        "publishable",
        EMAIL,
        jwks=Keys(public_keys()),
        http=httpx.Client(transport=httpx.MockTransport(server)),
    )
    app = create_app(cloud, store, arxiv, report_log=tmp_path / "r.jsonl", verifier=verifier)
    return _client(app, token())


def _files(folder: Path) -> list[Path]:
    return [p for p in folder.rglob("*") if p.is_file()]


def test_open_license_body_is_stored(
    cloud: Settings, store: SupabaseRepository, tmp_path: Path
) -> None:
    arxiv = FakeArxiv()
    client = _cloud_with(cloud, store, arxiv, tmp_path)
    paper = client.post("/papers", json=ADD).json()
    assert paper["sections"] and paper["has_file"] is False
    row = store.one("papers", {"id": paper["id"]})
    assert row is not None and row["sections"]
    assert arxiv.calls == ["html 2106.09685"]  # 원본 PDF는 받지도 두지도 않는다.
    assert _files(tmp_path / "data") == []


def test_closed_license_body_is_fetched_again_instead_of_stored(
    cloud: Settings, store: SupabaseRepository, tmp_path: Path
) -> None:
    arxiv = FakeArxiv()
    arxiv.html = CLOSED
    client = _cloud_with(cloud, store, arxiv, tmp_path)
    paper = client.post("/papers", json=ADD).json()
    paper_id = paper["id"]
    assert [s["heading"] for s in paper["sections"]][:2] == ["Abstract", "1 Introduction"]
    row = store.one("papers", {"id": paper_id})
    assert row is not None and row["sections"] is None and row["section_headings"]
    assert client.get(f"/papers/{paper_id}").json()["sections"] == paper["sections"]
    assert client.get("/papers").json()[0]["section_count"] == 4
    assert client.post(f"/papers/{paper_id}/sections/1/analyze").status_code == 200
    assert arxiv.calls == ["html 2106.09685"]  # 방금 받은 것을 기억해 다시 받지 않는다.

    # 서버를 다시 켜면 본문을 다시 받아야 한다. 저장된 해설은 받지 않고 바로 준다.
    again = _cloud_with(cloud, store, arxiv, tmp_path)
    assert again.get(f"/papers/{paper_id}/sections/1/analysis").status_code == 200
    assert again.post(f"/papers/{paper_id}/sections/1/analyze").json()["cached"] is True
    assert len(arxiv.calls) == 1
    fetched = again.get(f"/papers/{paper_id}").json()["sections"]
    assert [s["markdown"] for s in fetched] == [s["markdown"] for s in paper["sections"]]
    assert [s["analyzed"] for s in fetched] == [False, True, False, False]
    assert again.post(f"/papers/{paper_id}/sections/2/analyze").status_code == 200
    explain = {"answer": "x" * 30}
    assert again.post(f"/papers/{paper_id}/sections/2/explain", json=explain).status_code == 200
    assert arxiv.calls == ["html 2106.09685"] * 2
    row = store.one("papers", {"id": paper_id})
    assert row is not None and row["sections"] is None
    arxiv.down = True
    third = _cloud_with(cloud, store, arxiv, tmp_path)
    assert third.get(f"/papers/{paper_id}").status_code == 502
    assert third.get("/papers").status_code == 200


def test_uploaded_pdf_is_read_and_deleted(
    cloud: Settings, store: SupabaseRepository, tmp_path: Path
) -> None:
    client = _cloud_with(cloud, store, FakeArxiv(), tmp_path)
    for _ in range(2):  # 같은 파일을 다시 올려도 남지 않는다.
        paper = client.post("/papers/upload", files={"file": ("a.pdf", paper_pdf())}).json()
        assert paper["sections"] and paper["has_file"] is False
    assert client.get(f"/papers/{paper['id']}/file").status_code == 404
    broken = {"file": ("b.pdf", b"%PDF-1.7 x")}
    assert client.post("/papers/upload", files=broken).status_code == 422
    assert _files(tmp_path / "data") == []


def test_importing_a_local_export_keeps_only_open_bodies(
    cloud: Settings, store: SupabaseRepository, settings: Settings, tmp_path: Path
) -> None:
    arxiv = FakeArxiv()
    arxiv.html = CLOSED
    local_repo = SqliteRepository(settings.database_path)
    local_app = create_app(settings, local_repo, arxiv, report_log=tmp_path / "l.jsonl")
    local_client = TestClient(local_app, base_url="http://127.0.0.1:8000", client=("127.0.0.1", 1))
    local_client.post("/papers", json=ADD)
    exported = local_client.get("/export").json()
    assert exported["papers"][0]["sections"]  # 로컬에는 있다.
    local_repo.close()

    client = _cloud_with(cloud, store, arxiv, tmp_path)
    assert client.post("/import", json=exported).json()["papers"] == 1
    row = store.one("papers", {"id": exported["papers"][0]["id"]})
    assert row is not None and row["sections"] is None and row["owner_id"] is None


def test_local_mode_fills_and_stores_a_missing_body(tmp_path: Path, settings: Settings) -> None:
    """클라우드에서 내보낸 것(본문 없음)을 로컬에 가져오면 한 번 받아서 저장해 둔다."""
    arxiv = FakeArxiv()
    repo = SqliteRepository(settings.database_path)
    app = create_app(settings, repo, arxiv, report_log=tmp_path / "l.jsonl")
    client = TestClient(app, base_url="http://127.0.0.1:8000", client=("127.0.0.1", 1))
    paper = client.post("/papers", json=ADD).json()
    repo.update("papers", {"id": paper["id"]}, {"sections": None})
    fresh = create_app(settings, repo, arxiv, report_log=tmp_path / "l.jsonl")
    again = TestClient(fresh, base_url="http://127.0.0.1:8000", client=("127.0.0.1", 1))
    assert again.get(f"/papers/{paper['id']}").json()["sections"] == paper["sections"]
    row = repo.one("papers", {"id": paper["id"]})
    assert row is not None and row["sections"]
    repo.close()
