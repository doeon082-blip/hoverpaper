"""논문 API: 링크 등록(HTML·PDF 대체), 업로드, 목록·본문·원본, 사용자 격리."""

from collections.abc import Callable
from pathlib import Path

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.auth import local
from app.config import Settings
from app.ingest.arxiv_url import ArxivId
from app.ingest.types import (
    ArxivNotFoundError,
    ArxivUnavailableError,
    NoHtmlError,
    ParsedDocument,
    ParsedSection,
)
from app.main import create_app
from app.repo.base import Repository
from tests.pdf_factory import paper_pdf, scan_pdf

SAMPLE = (Path(__file__).parent / "fixtures" / "arxiv_sample.html").read_bytes()
NO_SECTIONS = b'<article class="ltx_document"><p>pdf only</p></article>'


class FakeArxiv:
    def __init__(self) -> None:
        self.html: bytes | None = SAMPLE
        self.pdf: bytes | None = paper_pdf()
        self.calls: list[str] = []
        self.down = False

    async def fetch_html(self, aid: ArxivId) -> bytes:
        self.calls.append(f"html {aid}")
        if self.down:
            raise ArxivUnavailableError()
        if self.html is None:
            raise NoHtmlError()
        return self.html

    async def fetch_pdf(self, aid: ArxivId) -> bytes:
        self.calls.append(f"pdf {aid}")
        if self.pdf is None:
            raise ArxivNotFoundError()
        return self.pdf


@pytest.fixture
def arxiv() -> FakeArxiv:
    return FakeArxiv()


@pytest.fixture
def app(settings: Settings, repo: Repository, arxiv: FakeArxiv, tmp_path: Path) -> FastAPI:
    return create_app(settings, repo, arxiv, report_log=tmp_path / "reported.jsonl")


def _add(client: TestClient, url: str = "https://arxiv.org/abs/2106.09685") -> dict[str, object]:
    response = client.post("/papers", json={"url": url})
    assert response.status_code == 200, response.text
    body: dict[str, object] = response.json()
    return body


def test_add_from_html_keeps_original_pdf(client: TestClient, arxiv: FakeArxiv) -> None:
    paper = _add(client)
    assert paper["title"] == "A Tiny Study of Widgets"
    assert paper["source_ref"] == "2106.09685"
    assert [s["heading"] for s in paper["sections"]][1] == "1 Introduction"  # type: ignore[index]
    assert paper["has_file"] is True
    file = client.get(f"/papers/{paper['id']}/file")
    assert file.status_code == 200 and file.content.startswith(b"%PDF-")
    assert arxiv.calls == ["html 2106.09685", "pdf 2106.09685"]
    # 같은 논문을 다시 넣으면 arXiv를 부르지 않는다.
    assert _add(client)["id"] == paper["id"]
    assert len(arxiv.calls) == 2
    assert len(client.get("/papers").json()) == 1


@pytest.mark.parametrize("html", [None, NO_SECTIONS])
def test_no_html_or_no_sections_uses_pdf(
    client: TestClient, arxiv: FakeArxiv, html: bytes | None
) -> None:
    arxiv.html = html
    paper = _add(client)
    assert [s["heading"] for s in paper["sections"]][1] == "1 Introduction"  # type: ignore[index]
    assert arxiv.calls == ["html 2106.09685", "pdf 2106.09685"]


def test_html_ok_even_if_pdf_missing(client: TestClient, arxiv: FakeArxiv) -> None:
    arxiv.pdf = None
    assert _add(client)["has_file"] is False


def test_arxiv_errors(client: TestClient, arxiv: FakeArxiv) -> None:
    assert client.post("/papers", json={"url": "https://evil.example/x"}).status_code == 400
    assert arxiv.calls == []
    arxiv.html, arxiv.pdf = None, None
    missing = client.post("/papers", json={"url": "2106.00000"})
    assert missing.status_code == 404
    assert missing.json()["detail"]["code"] == "ARXIV_NOT_FOUND"
    arxiv.down = True
    assert client.post("/papers", json={"url": "2106.00001"}).status_code == 502


def _upload(client: TestClient, data: bytes, name: str = "my paper.pdf") -> object:
    return client.post("/papers/upload", files={"file": (name, data, "application/pdf")})


def test_upload(client: TestClient, settings: Settings) -> None:
    response = _upload(client, paper_pdf())
    body = response.json()  # type: ignore[attr-defined]
    assert body["source_kind"] == "pdf" and body["source_ref"] == "my paper.pdf"
    assert body["has_file"] is True
    assert len(list(settings.papers_path.iterdir())) == 1
    summary = client.get("/papers").json()[0]
    assert summary["section_count"] == 4 and summary["read_count"] == 0


@pytest.mark.parametrize(
    ("data", "status", "code"),
    [
        (b"hello", 415, "NOT_PDF"),
        (scan_pdf(), 422, "PDF_NO_TEXT"),
        (b"%PDF-1.4 broken", 422, "PDF_BROKEN"),
        (b"%PDF-" + b"0" * (30 * 1024 * 1024), 413, "TOO_LARGE"),
    ],
)
def test_upload_errors(
    client: TestClient, settings: Settings, data: bytes, status: int, code: str
) -> None:
    response = _upload(client, data)
    assert response.status_code == status  # type: ignore[attr-defined]
    assert response.json()["detail"]["code"] == code  # type: ignore[attr-defined]
    assert not settings.papers_path.exists() or not list(settings.papers_path.iterdir())


def test_other_users_paper_is_404(
    client: TestClient,
    make_client: Callable[..., TestClient],
    repo: Repository,
) -> None:
    paper_id = _upload(client, paper_pdf()).json()["id"]  # type: ignore[attr-defined]
    local.set_remote_access(repo, True)
    token = "device-token-of-another-user"
    repo.create_device("someone-else", "phone", local.hash_token(token))
    other = make_client("192.168.0.9", "http://192.168.0.2:8000")
    headers = {"Authorization": f"Bearer {token}"}
    assert other.get("/papers", headers=headers).json() == []
    assert other.get(f"/papers/{paper_id}", headers=headers).status_code == 404
    assert other.get(f"/papers/{paper_id}/file", headers=headers).status_code == 404


def test_remove_from_library_keeps_data_and_readding_restores(
    client: TestClient, arxiv: FakeArxiv
) -> None:
    paper_id = _add(client)["id"]
    assert client.delete(f"/papers/{paper_id}").status_code == 204
    assert client.get("/papers").json() == []
    assert client.get(f"/papers/{paper_id}").status_code == 404
    assert client.delete(f"/papers/{paper_id}").status_code == 404
    # 본문은 남아 있어 다시 넣으면 같은 논문이고 arXiv를 또 부르지 않는다.
    assert _add(client)["id"] == paper_id
    assert len(arxiv.calls) == 2


def test_remove_other_users_paper_is_404(
    client: TestClient, make_client: Callable[..., TestClient], repo: Repository
) -> None:
    paper_id = _upload(client, paper_pdf()).json()["id"]  # type: ignore[attr-defined]
    local.set_remote_access(repo, True)
    token = "device-token-of-another-user"
    repo.create_device("someone-else", "phone", local.hash_token(token))
    other = make_client("192.168.0.9", "http://192.168.0.2:8000")
    headers = {"Authorization": f"Bearer {token}"}
    assert other.delete(f"/papers/{paper_id}", headers=headers).status_code == 404
    assert len(client.get("/papers").json()) == 1


def test_same_pdf_again_opens_without_parsing(
    client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    first = _upload(client, paper_pdf()).json()  # type: ignore[attr-defined]

    def fail(*args: object) -> object:
        raise AssertionError("같은 파일을 다시 읽으면 안 돼요")

    monkeypatch.setattr("app.services.papers.parse_pdf", fail)
    again = _upload(client, paper_pdf(), "other name.pdf").json()  # type: ignore[attr-defined]
    assert again["id"] == first["id"]
    # 목록에서 뺐다가 다시 열어도 마찬가지.
    client.delete(f"/papers/{first['id']}")
    back = _upload(client, paper_pdf()).json()  # type: ignore[attr-defined]
    assert back["id"] == first["id"]
    assert len(client.get("/papers").json()) == 1


def test_tables_saved_earlier_as_html_are_served_as_markdown(
    client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    """예전에 읽어 둔 논문은 다시 올려도 새로 읽지 않으니, 내보낼 때 바꿔 준다."""
    saved = ParsedSection("Results", "<table><tr><td>Model</td></tr><tr><td>LoRA</td></tr></table>")
    monkeypatch.setattr(
        "app.services.papers.parse_pdf", lambda *args: ParsedDocument("T", [], [saved])
    )
    paper_id = _upload(client, paper_pdf()).json()["id"]  # type: ignore[attr-defined]
    served = client.get(f"/papers/{paper_id}").json()["sections"][0]["markdown"]
    assert served.strip() == "| Model |\n| --- |\n| LoRA |"
