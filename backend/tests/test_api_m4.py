"""용어 상태, 내보내기·가져오기, 백업, 응답 시간(docs/spec/07: /health 50ms, 목록·저장 200ms)."""

import json
import time
from collections.abc import Callable
from datetime import date, timedelta
from pathlib import Path

from fastapi.testclient import TestClient

from app.config import Settings
from app.main import create_app
from app.repo.base import Repository
from app.repo.sqlite_repo import SqliteRepository
from app.services.backup import backup_if_needed
from tests.pdf_factory import paper_pdf


def _seed(client: TestClient) -> str:
    """논문 1편 + 분석 + 상태 + 형광펜 + 메모."""
    upload = client.post(
        "/papers/upload", files={"file": ("w.pdf", paper_pdf(), "application/pdf")}
    )
    paper_id = str(upload.json()["id"])
    analysis = client.post(f"/papers/{paper_id}/sections/1/analyze").json()
    term = analysis["terms"][0]["term"]
    client.put("/terms/state", json={"term": term, "kind": "term", "state": "unknown"})
    stamp = "1800000000000-0000-t"
    base = {"paper_id": paper_id, "page": 0, "updated_at": stamp, "device_id": "t"}
    changes = [
        {"table": "annotations", "row": {**base, "id": "h", "kind": "highlight",
                                         "quote": "frozen weights", "geometry": [[0, 0, 1, 1]]}},
        {"table": "annotations", "row": {**base, "id": "n", "kind": "note",
                                         "geometry": {"x": 0.1, "y": 0.2, "text": "내 메모"}}},
    ]  # fmt: skip
    assert client.post("/sync/push", json={"device_id": "t", "changes": changes}).json() == {
        "applied": 2,
        "rejected": [],
    }
    return paper_id


def test_term_state_roundtrip(client: TestClient) -> None:
    body = {"term": "  Low  Rank ", "kind": "term", "state": "fuzzy"}
    assert client.put("/terms/state", json=body).json()["term"] == "low rank"
    client.put("/terms/state", json={**body, "state": "known"})
    states = client.get("/terms/states?kind=term").json()
    assert [(s["term"], s["state"]) for s in states] == [("low rank", "known")]
    assert client.get("/terms/states?kind=english").json() == []
    bad = client.put("/terms/state", json={**body, "state": "maybe"})
    assert bad.status_code == 422


def test_export_formats(client: TestClient) -> None:
    paper_id = _seed(client)
    markdown = client.get(f"/papers/{paper_id}/export")
    assert markdown.headers["content-type"].startswith("text/markdown")
    for text in ("frozen weights", "내 메모", "[몰라]", "## 용어"):
        assert text in markdown.text
    assert client.get("/papers/nope/export").status_code == 404
    assert "frozen weights" in client.get("/export?format=md").text
    assert client.get("/export?format=csv").text.startswith("term,kind,state")
    assert "\t" in client.get("/export?format=anki").text
    assert client.get("/export?format=xml").status_code == 422
    data = client.get("/export?format=json").text
    assert "token" not in data and "devices" not in data


def test_anki_cards_keep_signs_that_look_like_tags(client: TestClient, repo: Repository) -> None:
    """Anki는 이 파일을 HTML로 읽는다. 'x<y'가 태그로 사라지면 안 된다."""
    paper_id = _seed(client)
    record = repo.paper_analyses(paper_id)[0]
    record.terms[0].short_def = "x<y & y>0\t일 때"
    repo.save_analysis("changed", record)
    line = next(row for row in client.get("/export?format=anki").text.splitlines() if "x" in row)
    assert "x&lt;y &amp; y&gt;0 일 때<br>" in line
    assert line.count("\t") == 1  # 앞면과 뒷면, 두 칸


def test_json_import_into_empty_db_is_identical(
    client: TestClient, settings: Settings, tmp_path: Path
) -> None:
    _seed(client)
    exported = client.get("/export").json()
    other = SqliteRepository(tmp_path / "other.db")
    app = create_app(settings, other, report_log=tmp_path / "r.jsonl")
    fresh = TestClient(app, base_url="http://127.0.0.1:8000", client=("127.0.0.1", 1))
    result = fresh.post("/import", json=exported).json()
    assert result["papers"] == 1 and result["skipped"] == 0
    again = fresh.get("/export").json()
    for data in (exported, again):
        data.pop("exported_at")
    assert json.dumps(again, sort_keys=True) == json.dumps(exported, sort_keys=True)
    # 두 번 가져와도 같다.
    assert fresh.post("/import", json={**exported, "exported_at": "x"}).json()["rows"] == 0
    assert fresh.post("/import", json={"hello": 1}).status_code == 422
    other.close()


def test_backup_keeps_14(sqlite_repo: SqliteRepository, tmp_path: Path) -> None:
    repo = sqlite_repo
    repo.set_setting("k", "v")
    folder = tmp_path / "backups"
    first = date(2026, 1, 1)
    for day in range(15):
        assert backup_if_needed(repo, folder, first + timedelta(days=day)) is not None
    names = sorted(p.name for p in folder.iterdir())
    assert len(names) == 14 and names[0] == "local-2026-01-02.db"
    assert backup_if_needed(repo, folder, first + timedelta(days=14)) is None
    copy = SqliteRepository(folder / names[-1])
    assert copy.get_setting("k") == "v"
    copy.close()


def _elapsed(call: Callable[[], object]) -> float:
    started = time.perf_counter()
    call()
    return time.perf_counter() - started


def test_response_times(client: TestClient) -> None:
    paper_id = _seed(client)
    assert _elapsed(lambda: client.get("/health")) < 0.05
    assert _elapsed(lambda: client.get("/papers")) < 0.2
    assert _elapsed(lambda: client.get(f"/papers/{paper_id}")) < 0.2
    body = {"term": "x", "kind": "term", "state": "known"}
    assert _elapsed(lambda: client.put("/terms/state", json=body)) < 0.2


def test_vocabulary_joins_terms_states_and_papers(client: TestClient) -> None:
    paper_id = _seed(client)
    analysis = client.post(f"/papers/{paper_id}/sections/1/analyze").json()
    name = analysis["terms"][0]["term"]
    client.put("/terms/state", json={"term": name, "kind": "term", "state": "fuzzy"})
    client.put("/terms/state", json={"term": "penword", "kind": "english", "state": "unknown"})
    entries = {e["term"].lower(): e for e in client.get("/terms/vocab").json()}
    assert entries[name.lower()]["state"] == "fuzzy"
    assert entries[name.lower()]["paper_count"] == 1
    assert entries[name.lower()]["short_def"]
    assert entries["penword"]["paper_count"] == 0 and entries["penword"]["kind"] == "english"
