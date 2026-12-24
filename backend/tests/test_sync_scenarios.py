"""동기화 시나리오 6개(docs/spec/27d)와 push·pull API.

기기 A·B는 각자 논리 시계를 갖고 오프라인에서 행을 만든 뒤 push한다.
"""

from typing import Any

import pytest
from fastapi.testclient import TestClient

from app.auth.local import LOCAL_USER_ID
from app.ingest.types import ParsedDocument, ParsedSection
from app.repo.sqlite_repo import SqliteRepository
from app.sync.clock import Clock

BASE_MS = 1_800_000_000_000


class Device:
    """오프라인 기기 하나: 시계(틀릴 수 있음), 보낼 목록, 받은 행."""

    def __init__(self, client: TestClient, name: str, skew_ms: int = 0) -> None:
        self.client = client
        self.name = name
        self.ms = BASE_MS + skew_ms
        self.clock = Clock(name, now_ms=lambda: self.ms)
        self.outbox: list[dict[str, Any]] = []
        self.rows: dict[tuple[str, str], dict[str, Any]] = {}
        self.since = 0

    def wait(self, seconds: int) -> None:
        self.ms += seconds * 1000

    def write(self, table: str, row: dict[str, Any], deleted: bool = False) -> dict[str, Any]:
        stamp = self.clock.now()
        full = {**row, "updated_at": stamp, "device_id": self.name}
        full["deleted_at"] = stamp if deleted else None
        self.outbox.append({"table": table, "row": full})
        return full

    def push(self, keep: bool = False) -> dict[str, Any]:
        body = {"device_id": self.name, "changes": self.outbox}
        response = self.client.post("/sync/push", json=body)
        assert response.status_code == 200, response.text
        if not keep:
            self.outbox = []
        result: dict[str, Any] = response.json()
        return result

    def pull(self) -> None:
        while True:
            body = self.client.get(f"/sync/pull?since={self.since}").json()
            for change in body["changes"]:
                row = change["row"]
                self.clock.receive(row["updated_at"])
                self.rows[(change["table"], row["id"])] = row
            if body["next"] == self.since:
                return
            self.since = body["next"]

    def live(self, table: str) -> list[dict[str, Any]]:
        return [r for (t, _), r in self.rows.items() if t == table and r["deleted_at"] is None]


@pytest.fixture
def paper_id(repo: SqliteRepository) -> str:
    document = ParsedDocument(title="P", authors=[], sections=[ParsedSection("1 A", "text")])
    return repo.upsert_paper(
        LOCAL_USER_ID,
        document,
        paper_key="arxiv:sync",
        source_kind="arxiv",
        source_ref="sync",
        private=False,
        store_sections=True,
    ).id


@pytest.fixture
def a(client: TestClient) -> Device:
    return Device(client, "device-a")


@pytest.fixture
def b(client: TestClient) -> Device:
    return Device(client, "device-b")


def _highlight(paper_id: str, ident: str, color: str = "yellow") -> dict[str, Any]:
    return {
        "id": ident,
        "paper_id": paper_id,
        "page": 0,
        "kind": "highlight",
        "color": color,
        "quote": f"quote {ident}",
        "geometry": [[0.1, 0.1, 0.5, 0.12]],
        "source": "app",
    }


def test_1_offline_highlights_merge(a: Device, b: Device, paper_id: str) -> None:
    a.write("annotations", _highlight(paper_id, "a1"))
    b.write("annotations", _highlight(paper_id, "b1"))
    assert a.push()["applied"] == 1 and b.push()["applied"] == 1
    a.pull()
    b.pull()
    assert len(a.live("annotations")) == 2 and len(b.live("annotations")) == 2


def test_2_later_edit_wins(a: Device, b: Device, paper_id: str) -> None:
    a.write("annotations", _highlight(paper_id, "h", "green"))
    b.wait(5)
    b.write("annotations", _highlight(paper_id, "h", "pink"))
    b.push()  # 늦은 것이 먼저 도착해도 결과는 같다.
    assert a.push()["applied"] == 0
    a.pull()
    assert a.live("annotations")[0]["color"] == "pink"


def test_3_delete_beats_older_edit(a: Device, b: Device, paper_id: str) -> None:
    a.write("annotations", _highlight(paper_id, "h"))
    a.push()
    b.pull()
    b.wait(1)
    b.write("annotations", _highlight(paper_id, "h", "blue"))  # 먼저 수정
    a.wait(10)
    a.write("annotations", _highlight(paper_id, "h"), deleted=True)  # 나중에 삭제
    a.push()
    b.push()
    b.pull()
    assert b.live("annotations") == []
    assert b.rows[("annotations", "h")]["deleted_at"] is not None


def _state(ident: str, state: str, source: str) -> dict[str, Any]:
    return {"id": ident, "term": "Adapter", "kind": "term", "state": state, "source": source}


@pytest.mark.parametrize("button_first", [True, False])
def test_4_button_beats_pen(a: Device, b: Device, button_first: bool) -> None:
    a.write("user_term_states", _state("s-a", "known", "button"))
    b.wait(60)  # 펜이 시각은 더 늦다.
    b.write("user_term_states", _state("s-b", "fuzzy", "pen"))
    for device in (a, b) if button_first else (b, a):
        device.push()
    states = a.client.get("/terms/states").json()
    assert [(s["term"], s["state"]) for s in states] == [("adapter", "known")]


def test_5_fast_clock_does_not_reorder(client: TestClient, paper_id: str) -> None:
    a = Device(client, "device-a", skew_ms=10 * 60 * 1000)  # A 시계가 10분 빠름
    b = Device(client, "device-b")
    a.write("annotations", _highlight(paper_id, "h", "green"))
    a.push()
    b.pull()  # A의 시각을 받은 뒤에는
    b.wait(1)
    b.write("annotations", _highlight(paper_id, "h", "pink"))  # B의 수정이 더 뒤다.
    assert b.push()["applied"] == 1
    a.pull()
    assert a.live("annotations")[0]["color"] == "pink"


def test_6_same_push_twice(a: Device, paper_id: str, repo: SqliteRepository) -> None:
    a.write("annotations", _highlight(paper_id, "h"))
    a.write("review_log", {"id": "r1", "term": "adapter", "kind": "term", "grade": "good",
                           "reviewed_at": "2026-12-23T00:00:00+00:00"})  # fmt: skip
    assert a.push(keep=True)["applied"] == 2
    before = len(repo.select("sync_changes", {}))
    assert a.push()["applied"] == 0
    assert len(repo.select("sync_changes", {})) == before
    assert len(repo.select("annotations", {})) == 1
    assert len(repo.select("review_log", {})) == 1


def test_review_log_is_append_only(a: Device) -> None:
    row = {"id": "r1", "term": "x", "kind": "term", "grade": "good", "reviewed_at": "t"}
    a.write("review_log", row)
    a.push()
    a.wait(5)
    a.write("review_log", {**row, "grade": "again"})
    assert a.push()["applied"] == 0
    a.pull()
    assert a.live("review_log")[0]["grade"] == "good"


def test_rejections(a: Device, repo: SqliteRepository, paper_id: str) -> None:
    repo.put_row(
        "someone-else",
        "annotations",
        {
            **_highlight("11111111-1111-4111-8111-111111111111", "theirs"),
            "updated_at": "1800000000000-0000-z",
            "device_id": "z",
            "deleted_at": None,
        },  # fmt: skip
    )
    a.write("annotations", _highlight(paper_id, "theirs"))
    a.write("annotations", _highlight("no-such-paper", "n"))
    a.write("devices", {"id": "d"})
    a.outbox.append({"table": "annotations", "row": {"id": "bad"}})
    result = a.push()
    assert result["applied"] == 0
    assert [r["reason"] for r in result["rejected"]] == [
        "NOT_YOURS",
        "NO_PAPER",
        "UNKNOWN_TABLE",
        "INVALID_ROW",
    ]


def test_reading_tables_and_pull_cursor(a: Device, b: Device, paper_id: str) -> None:
    a.write(
        "reading_progress",
        {"id": "p1", "paper_id": paper_id, "section_idx": 0, "read_at": "2026-12-24T00:00:00Z"},
    )
    a.write("reading_position", {"id": "q1", "paper_id": paper_id, "page": 3, "scroll": 0.5})
    a.write("phrases", {"id": "f1", "phrase": "we argue that", "meaning": "주장한다"})
    assert a.push()["applied"] == 3
    b.pull()
    assert len(b.rows) == 3
    since = b.since
    b.pull()
    assert b.since == since
    assert a.client.get("/papers").json()[0]["read_count"] == 1


def test_push_limit(client: TestClient) -> None:
    changes = [{"table": "annotations", "row": {}}] * 501
    response = client.post("/sync/push", json={"device_id": "a", "changes": changes})
    assert response.status_code == 422
