"""사람이 이상하게 넣는 입력을 흉내 낸다. 어떤 입력에도 500이 아니라 안내가 나와야 한다."""

import io
import json
from collections.abc import Callable
from typing import Any

import pytest
from fastapi.testclient import TestClient
from PIL import Image

from tests.pdf_factory import paper_pdf, scan_pdf

WEIRD_TEXT = [
    "",
    " ",
    "\x00",
    "' OR 1=1 --",
    '"; DROP TABLE papers; --',
    "<script>alert(1)</script>",
    "../../etc/passwd",
    "%s%n{}{0}",
    "😀" * 50,
    "가" * 5000,
    "a*) (b|c [",
]


def _png(width: int = 40, height: int = 40) -> bytes:
    out = io.BytesIO()
    Image.new("RGB", (width, height), "white").save(out, "PNG")
    return out.getvalue()


FILES: dict[str, bytes] = {
    "빈 파일": b"",
    "글 파일을 pdf로": b"hello, this is not a pdf",
    "머리만 pdf": b"%PDF-1.7\n",
    "잘린 pdf": paper_pdf()[:300],
    "가운데가 깨진 pdf": paper_pdf()[:200] + b"\x00" * 500 + paper_pdf()[-100:],
    "글자 없는 pdf": scan_pdf(),
    "exe": b"MZ\x90\x00" + b"\x00" * 100,
    "zip(워드 흉내)": b"PK\x03\x04" + b"\x00" * 100,
    "깨진 png": b"\x89PNG\r\n\x1a\n" + b"junk",
    "깨진 jpg": b"\xff\xd8\xffjunk",
    "아주 작은 그림": _png(1, 1),
    "아주 긴 그림": _png(4, 9000),
}

NAMES = ["", "a" * 1000 + ".pdf", "../../x.pdf", "한글 이름 (1).PDF", "x\x00.pdf", "<img>.pdf"]


def _calm(response: Any) -> None:
    assert response.status_code < 500, (response.status_code, response.text[:300])


@pytest.fixture
def client(make_client: Callable[..., TestClient]) -> TestClient:
    return make_client()


@pytest.mark.parametrize("name", list(FILES))
def test_strange_files(client: TestClient, name: str) -> None:
    _calm(client.post("/papers/upload", files={"file": ("x.pdf", FILES[name])}))


@pytest.mark.parametrize("name", NAMES)
def test_strange_file_names(client: TestClient, name: str) -> None:
    _calm(client.post("/papers/upload", files={"file": (name, paper_pdf())}))


@pytest.mark.parametrize(
    "url",
    [
        *WEIRD_TEXT,
        "https://evil.example/abs/2106.09685",
        "http://127.0.0.1:22/",
        "file:///etc/passwd",
        "https://arxiv.org/abs/",
        "https://arxiv.org.evil.example/abs/2106.09685",
        "https://arxiv.org@evil.example/abs/2106.09685",
        "javascript:alert(1)",
    ],
)
def test_strange_links(client: TestClient, url: str) -> None:
    response = client.post("/papers", json={"url": url})
    assert 400 <= response.status_code < 500, response.text[:200]


def test_strange_ids_and_numbers(client: TestClient) -> None:
    paper = client.post("/papers/upload", files={"file": ("p.pdf", paper_pdf())}).json()
    for bad in ["nope", "..", "%00", "' OR 1=1", "a" * 3000]:
        for path in ["", "/file", "/readiness", "/export"]:
            _calm(client.get(f"/papers/{bad}{path}"))
    for idx in [-1, -999, 999, 10**20]:
        _calm(client.post(f"/papers/{paper['id']}/sections/{idx}/analyze", json={}))
        _calm(client.get(f"/papers/{paper['id']}/sections/{idx}/analysis"))
        _calm(client.get(f"/papers/{paper['id']}/references/{idx}"))
        _calm(
            client.post(f"/papers/{paper['id']}/sections/{idx}/explain", json={"answer": "x" * 20})
        )


@pytest.mark.parametrize("text", WEIRD_TEXT)
def test_strange_words(client: TestClient, text: str) -> None:
    _calm(client.get("/search", params={"q": text}))
    _calm(client.put("/terms/state", json={"term": text, "kind": "term", "state": "fuzzy"}))
    _calm(client.post("/study/review", json={"term": text, "kind": "term", "grade": "good"}))
    _calm(client.post("/pair", json={"code": text, "device_name": text}))
    _calm(client.get("/study/due"))
    _calm(client.get("/terms/vocab"))
    _calm(client.get("/export", params={"format": "csv"}))


# 글을 길이로 자르면 이모지가 반 토막 날 수 있다(JSON에는 \ud83d처럼 실린다).
HALF = "\\ud83d"
HALF_BODIES = [
    ("POST", "/translate", f'{{"text": "a{HALF}", "target": "ko"}}'),
    ("POST", "/tidy", f'{{"text": "서류{HALF}"}}'),
    ("PUT", "/terms/state", f'{{"term": "a{HALF}", "kind": "term", "state": "fuzzy"}}'),
    ("POST", "/study/review", f'{{"term": "a{HALF}", "kind": "term", "grade": "good"}}'),
    ("POST", "/papers", f'{{"url": "{HALF}"}}'),
    ("POST", "/pair", f'{{"code": "{HALF}", "device_name": "{HALF}"}}'),
    (
        "POST",
        "/sync/push",
        f'{{"device_id": "d", "changes": [{{"table": "phrases", "row": {{"id": "p", '
        f'"phrase": "{HALF}", "meaning": "m", "device_id": "d", '
        f'"updated_at": "1800000000000-0000-d"}}}}]}}',
    ),
]


@pytest.mark.parametrize(("method", "path", "body"), HALF_BODIES)
def test_half_a_character(client: TestClient, method: str, path: str, body: str) -> None:
    headers = {"Content-Type": "application/json"}
    response = client.request(method, path, content=body.encode(), headers=headers)
    _calm(response)
    for later in ["/sync/pull", "/terms/vocab", "/terms/states", "/export?format=json", "/papers"]:
        _calm(client.get(later))


JUNK: list[Any] = [
    None,
    1,
    -(10**30),
    1e308,
    True,
    "",
    "x",
    [],
    [None],
    {},
    {"a": 1},
    "2026-99-99",
    "\x00",
    "a\x1fb",  # 서버가 여러 열을 한 줄로 적을 때 쓰는 구분 문자
]
TABLES = [
    "user_term_states",
    "reading_progress",
    "reading_position",
    "annotations",
    "review_log",
    "phrases",
    "papers",
    "sqlite_master",
    "",
]
FIELDS = [
    "id",
    "term",
    "kind",
    "state",
    "paper_id",
    "section_idx",
    "page",
    "geometry",
    "updated_at",
    "device_id",
    "deleted_at",
    "grade",
    "reviewed_at",
    "color",
    "quote",
    "source",
    "scroll",
    "phrase",
    "meaning",
]


@pytest.mark.parametrize("table", TABLES)
def test_junk_sync_rows(client: TestClient, table: str) -> None:
    for value in JUNK:
        row = dict.fromkeys(FIELDS, value)
        _calm(
            client.post(
                "/sync/push", json={"device_id": "d", "changes": [{"table": table, "row": row}]}
            )
        )
    for field in FIELDS:
        for value in JUNK:
            row: dict[str, Any] = {
                "id": "0190a000-0000-7000-8000-000000000001",
                "term": "t",
                "kind": "term",
                "state": "fuzzy",
                "updated_at": "0000000000001-0000-d",
                "device_id": "d",
                field: value,
            }
            _calm(
                client.post(
                    "/sync/push", json={"device_id": "d", "changes": [{"table": table, "row": row}]}
                )
            )
    # 쓰레기를 받은 뒤에도 읽기는 멀쩡해야 한다.
    for path in [
        "/sync/pull",
        "/terms/vocab",
        "/terms/states",
        "/study/due",
        "/study/stats",
        "/export?format=json",
        "/search?q=t",
        "/papers",
    ]:
        _calm(client.get(path))


@pytest.mark.parametrize(
    "broken",
    [
        {"sections": [{"heading": "h"}]},
        {"source_kind": "word"},
        {"section_headings": 1},
        {"id": "p1"},
        {"created_at": "yesterday"},
    ],
)
def test_broken_paper_in_import(client: TestClient, broken: dict[str, Any]) -> None:
    """손댄 JSON이 '성공'으로 저장되면 그 뒤로 라이브러리가 열리지 않는다."""
    paper = {
        "id": "11111111-1111-4111-8111-111111111111",
        "paper_key": "pdf:x",
        "source_kind": "pdf",
        "source_ref": "a.pdf",
        "title": "t",
        "authors": [],
        "sections": [{"heading": "h", "markdown": "m"}],
        "section_headings": ["h"],
        "owner_id": "local",
        "created_at": "2026-12-24",
        "added_at": "2026-12-24",
    }
    body = {"version": 1, "exported_at": "x", "analyses": [], "aliases": [], "tables": {}}
    response = client.post("/import", json={**body, "papers": [{**paper, **broken}]})
    assert response.status_code == 422, response.text
    assert client.get("/papers").status_code == 200
    # 멀쩡한 것은 그대로 들어간다.
    assert client.post("/import", json={**body, "papers": [paper]}).json()["papers"] == 1
    saved = client.get(f"/papers/{paper['id']}").json()
    assert saved["sections"][0]["markdown"] == "m"


def _valid_rows(paper_id: str) -> dict[str, dict[str, Any]]:
    """표마다 그대로 보내면 저장되는 행. 여기서 한 칸씩 망가뜨린다."""
    common = {"updated_at": "1800000000000-0000-d", "device_id": "d", "deleted_at": None}
    ink = {"page": 0, "kind": "ink", "geometry": [[0.1, 0.1, 0.5]], "source": "app"}
    review = {"term": "t", "kind": "term", "grade": "good", "reviewed_at": "2026-12-24T00:00:00Z"}
    rows: dict[str, dict[str, Any]] = {
        "annotations": {"paper_id": paper_id, **ink},
        "user_term_states": {"term": "t", "kind": "term", "state": "fuzzy"},
        "reading_progress": {"paper_id": paper_id, "section_idx": 0, "read_at": "2026-12-24"},
        "reading_position": {"paper_id": paper_id, "page": 0, "section_idx": 0, "scroll": 0.5},
        "review_log": review,
        "phrases": {"phrase": "in turn", "meaning": "차례로", "paper_id": paper_id},
    }
    return {
        table: {"id": f"0190a000-0000-7000-8000-00000000000{n}", **row, **common}
        for n, (table, row) in enumerate(rows.items())
    }


def test_one_junk_field_in_a_good_row(client: TestClient) -> None:
    paper = client.post("/papers/upload", files={"file": ("a.pdf", paper_pdf())}).json()

    def push(table: str, row: dict[str, Any]) -> Any:
        body = {"device_id": "d", "changes": [{"table": table, "row": row}]}
        return client.post("/sync/push", json=body)

    for table, good in _valid_rows(paper["id"]).items():
        assert push(table, good).json() == {"applied": 1, "rejected": []}, table
        for field in good:
            for value in JUNK:
                _calm(push(table, {**good, field: value}))
                _calm(client.get("/sync/pull"))
    for path in ["/terms/vocab", "/study/due", "/study/stats", "/study/phrases"]:
        _calm(client.get(path))
    for path in ["/export?format=json", "/export?format=md", "/search?q=in", "/papers"]:
        _calm(client.get(path))


@pytest.mark.parametrize(
    ("table", "field", "value"),
    [
        ("reading_progress", "read_at", "어제"),
        ("user_term_states", "next_review_at", "soon"),
        ("annotations", "page", 10**12),
        ("reading_position", "section_idx", -1),
    ],
)
def test_values_a_database_cannot_hold_are_rejected(
    client: TestClient, table: str, field: str, value: Any
) -> None:
    paper = client.post("/papers/upload", files={"file": ("a.pdf", paper_pdf())}).json()
    rows = _valid_rows(paper["id"])
    changes = [
        {"table": table, "row": {**rows[table], field: value}},
        {"table": "phrases", "row": rows["phrases"]},
    ]
    result = client.post("/sync/push", json={"device_id": "d", "changes": changes}).json()
    # 잘못된 한 줄만 거절하고 나머지는 들어간다. 전부 500이면 기기가 같은 묶음을 영원히 다시 보낸다.
    assert result["applied"] == 1
    assert [r["reason"] for r in result["rejected"]] == ["INVALID_ROW"]


@pytest.mark.parametrize(
    "body",
    [
        *JUNK,
        {"version": 1},
        {"version": 1, "papers": None},
        {"version": 1, "papers": [None]},
        {"version": 1, "papers": [{}], "rows": [{}]},
        {"papers": "x", "rows": "y"},
    ],
)
def test_junk_import(client: TestClient, body: Any) -> None:
    _calm(
        client.post(
            "/import", content=json.dumps(body), headers={"Content-Type": "application/json"}
        )
    )
    _calm(
        client.post("/import", content=b"{not json", headers={"Content-Type": "application/json"})
    )
