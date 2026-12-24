"""Supabase 저장소에만 있는 것: Postgres가 거절하는 값, 나눠 읽기, 검색 글자."""

import uuid

import pytest

from app.ingest.types import ParsedDocument, ParsedSection
from app.repo.base import now_iso
from app.repo.supabase_repo import SupabaseRepository
from tests.conftest import MIGRATIONS
from tests.fake_supabase import FakeApiError, FakeSupabase

USER = str(uuid.uuid4())


def _store(**options: int) -> tuple[SupabaseRepository, FakeSupabase]:
    db = FakeSupabase(MIGRATIONS / "supabase", strict_users=True, **options)
    return SupabaseRepository(db), db


def _paper(repo: SupabaseRepository, title: str = "t") -> str:
    section = ParsedSection(heading="h", markdown="본\x00문")
    doc = ParsedDocument(title=title, authors=[], sections=[section])
    return repo.upsert_paper(
        USER,
        doc,
        paper_key=uuid.uuid4().hex,
        source_kind="pdf",
        source_ref="x.pdf",
        private=True,
        store_sections=True,
    ).id


def test_odd_paper_id_is_simply_not_found() -> None:
    repo, db = _store()
    for paper_id in ("abc", "", "1 or 1=1"):
        assert repo.get_paper(USER, paper_id) is None
        repo.delete("user_papers", {"user_id": USER, "paper_id": paper_id})
        repo.update("papers", {"id": paper_id}, {"title": "x"})
    assert db.requests == 0  # DB는 uuid가 아닌 값에 오류를 내므로 아예 묻지 않는다.
    with pytest.raises(FakeApiError):  # 저장은 버그이므로 조용히 넘기지 않는다.
        repo.insert("user_papers", {"user_id": USER, "paper_id": "abc"})


def test_nul_characters_are_removed() -> None:
    repo, _ = _store()
    paper_id = _paper(repo, "깨진\x00 PDF")
    paper = repo.get_paper(USER, paper_id)
    assert paper is not None and paper.title == "깨진 PDF"
    assert paper.sections is not None and paper.sections[0].markdown == "본문"
    row = {
        "id": "a1",
        "paper_id": paper_id,
        "page": 1,
        "kind": "highlight",
        "color": None,
        "quote": "뽑은\x00글",
        "geometry": [{"text": "a\x00b"}],
        "source": "app",
        "updated_at": "1-0-a",
        "device_id": "a",
        "deleted_at": None,
    }
    repo.put_row(USER, "annotations", row)
    saved = repo.get_row(USER, "annotations", {"id": "a1"})
    assert saved is not None
    assert saved["quote"] == "뽑은글" and saved["geometry"] == [{"text": "ab"}]


def test_reads_more_than_one_page() -> None:
    repo, db = _store(max_rows=2)
    for index in range(5):
        repo.insert("term_aliases", {"alias": f"a{index}", "canonical": "c"})
    before = db.requests
    assert [r["alias"] for r in repo.select("term_aliases", {})] == ["a0", "a1", "a2", "a3", "a4"]
    assert db.requests - before == 3  # 2개씩 세 번
    assert len(repo.select("term_aliases", {}, limit=3)) == 3


@pytest.mark.parametrize(
    ("query", "found"),
    [("100%", ["100% 정확"]), ("a_b", ["a_b 이름"]), ("x*y", ["x*y 곱"]), ("c\\d", ["c\\d 경로"])],
)
def test_search_takes_wildcards_literally(query: str, found: list[str]) -> None:
    repo, _ = _store()
    for text in ("100% 정확", "1000 정확", "a_b 이름", "axb 이름", "x*y 곱", "xzy 곱", "c\\d 경로"):
        repo.index_text(USER, "phrase", uuid.uuid4().hex, None, text)
    assert [r["text"] for r in repo.search(USER, query, 10)] == found


def test_stored_times_read_back_as_utc() -> None:
    repo, _ = _store()
    repo.insert("reference_cache", {"key": "k", "fetched_at": "2026-12-24T09:00:00+09:00"})
    assert repo.select("reference_cache", {})[0]["fetched_at"] == "2026-12-24T00:00:00+00:00"
    assert now_iso()  # 저장소가 쓰는 시각 모양도 받아들인다.
    repo.insert("reference_cache", {"key": "n", "fetched_at": now_iso()})


def test_library_and_first_sync_do_not_query_row_by_row() -> None:
    repo, db = _store()
    ids = [_paper(repo, f"p{n}") for n in range(150)]
    for index, paper_id in enumerate(ids[:40]):
        row = {
            "id": f"r{index}",
            "paper_id": paper_id,
            "section_idx": 0,
            "read_at": now_iso(),
            "updated_at": "1-0-a",
            "device_id": "a",
            "deleted_at": None,
        }
        repo.put_row(USER, "reading_progress", row)
    before = db.requests
    papers = repo.list_papers(USER)
    assert len(papers) == 150 and sum(p.read_count for p in papers) == 40
    assert db.requests - before <= 4  # 목록, 논문 두 묶음, 읽은 기록
    before = db.requests
    rows, _ = repo.changes_since(USER, 0, 500)
    assert [table for table, _ in rows] == ["reading_progress"] * 40
    assert [r["id"] for _, r in rows] == [f"r{index}" for index in range(40)]
    assert db.requests - before == 2  # 바뀐 번호, 그 표
