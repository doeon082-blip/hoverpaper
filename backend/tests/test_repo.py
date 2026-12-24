"""저장소: 사용자 격리, 마이그레이션 반복 실행, SQLite·Supabase 스키마 이름 일치."""

import re
from pathlib import Path

from app.ingest.types import ParsedDocument, ParsedSection
from app.repo.base import Repository
from app.repo.sqlite_repo import SqliteRepository, migrate

MIGRATIONS = Path(__file__).resolve().parents[1] / "migrations"


def _document(title: str = "A Paper") -> ParsedDocument:
    return ParsedDocument(
        title=title,
        authors=["Kim"],
        sections=[ParsedSection("1 Introduction", "본문")],
        references=["[1] Ref"],
        license_url=None,
        page_count=1,
    )


def _save(repo: Repository, user_id: str, *, private: bool) -> str:
    kind = "pdf" if private else "arxiv"
    paper = repo.upsert_paper(
        user_id,
        _document(),
        paper_key="key-1",
        source_kind=kind,
        source_ref="ref",
        private=private,
        store_sections=True,
    )
    return paper.id


def test_private_papers_are_isolated(repo: Repository) -> None:
    mine = _save(repo, "me", private=True)
    assert repo.get_paper("you", mine) is None
    assert repo.list_papers("you") == []
    assert [p.id for p in repo.list_papers("me")] == [mine]
    # 같은 파일을 다른 사람이 올려도 서로 다른 행이다.
    assert _save(repo, "you", private=True) != mine


def test_public_paper_is_shared_but_lists_are_not(repo: Repository) -> None:
    paper_id = _save(repo, "me", private=False)
    assert repo.get_paper("you", paper_id) is None  # 아직 내 목록에 안 넣음
    assert _save(repo, "you", private=False) == paper_id
    assert repo.get_paper("you", paper_id) is not None


def test_user_rows_are_isolated(repo: Repository) -> None:
    row = {
        "id": "s1",
        "term": "attention",
        "kind": "term",
        "state": "known",
        "source": "button",
        "updated_at": "1-0-a",
        "device_id": "a",
        "deleted_at": None,
        "next_review_at": None,
    }
    repo.put_row("me", "user_term_states", row)
    assert [s.term for s in repo.list_term_states("me")] == ["attention"]
    assert repo.list_term_states("you") == []
    assert repo.changes_since("you", 0, 10) == ([], 0)
    rows, seq = repo.changes_since("me", 0, 10)
    assert len(rows) == 1 and seq > 0
    assert repo.incr_usage("me", "2026-12-23") == 1
    assert repo.get_usage("you", "2026-12-23") == 0


def test_list_condition_picks_any_of_the_values(repo: Repository) -> None:
    for alias in ("a,b", 'c "d"', " e", "(f)"):
        repo.add_alias(alias, "x")
    found = repo.select("term_aliases", {"alias": ["a,b", 'c "d"', " e", "(f)", "none"]})
    assert sorted(r["alias"] for r in found) == [" e", "(f)", "a,b", 'c "d"']
    assert repo.select("term_aliases", {"alias": []}) == []


def test_migrate_twice_is_the_same(tmp_path: Path) -> None:
    path = tmp_path / "twice.db"
    first = SqliteRepository(path)
    schema = list(first.connection.execute("select name, sql from sqlite_master order by name"))
    first.set_setting("k", "v")
    migrate(first.connection)
    first.close()
    second = SqliteRepository(path)
    again = list(second.connection.execute("select name, sql from sqlite_master order by name"))
    assert [tuple(r) for r in schema] == [tuple(r) for r in again]
    assert second.get_setting("k") == "v"
    second.close()


def _columns(folder: str) -> dict[str, set[str]]:
    """마이그레이션 SQL에서 표별 컬럼 이름을 뽑는다."""
    sql = "\n".join(p.read_text() for p in sorted((MIGRATIONS / folder).glob("*.sql")))
    sql = re.sub(r"--[^\n]*", "", sql)
    tables: dict[str, set[str]] = {}
    pattern = r"create\s+(?:virtual\s+)?table\s+(?:if not exists\s+)?(\w+)(?:\s+using\s+\w+)?\s*\("
    for match in re.finditer(pattern, sql, re.IGNORECASE):
        depth, part, parts = 1, "", []
        for char in sql[match.end() :]:
            depth += {"(": 1, ")": -1}.get(char, 0)
            if depth == 0:
                break
            if char == "," and depth == 1:
                parts.append(part)
                part = ""
            else:
                part += char
        parts.append(part)
        keywords = {"primary", "unique", "foreign", "check", "constraint"}
        names: set[str] = set()
        for item in parts:
            words = item.split()
            # "tokenize = 'trigram'" 같은 가상 테이블 옵션은 컬럼이 아니다.
            is_option = re.match(r"\s*\w+\s*=", item) is not None
            if words and not is_option and words[0].lower() not in keywords:
                names.add(words[0].strip('"').lower())
        tables[match.group(1).lower()] = names
    return tables


def test_sqlite_and_supabase_columns_match() -> None:
    sqlite, supabase = _columns("sqlite"), _columns("supabase")
    assert set(sqlite) == set(supabase)
    for table, names in sqlite.items():
        assert names == supabase[table], table
