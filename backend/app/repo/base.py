"""저장소 계층. 도메인 로직은 여기 한 곳에 두고, SQLite·Supabase는 아래 기본 연산만 구현한다.

사용자 데이터를 다루는 함수는 첫 인자가 항상 user_id다(다른 사용자 데이터가 섞이지 않게).
논문 해설 캐시(term_annotations)만 사용자끼리 공유한다.
"""

import re
import uuid
from abc import ABC, abstractmethod
from collections import Counter
from datetime import UTC, datetime
from typing import Any

from app.ingest.types import ParsedDocument
from app.models import (
    AnalysisRecord,
    Device,
    LlmCall,
    Paper,
    PaperSummary,
    PhraseOut,
    Section,
    TermOut,
    TermState,
)

# 동기화 테이블과, 한 사용자 안에서 행을 구분하는 자연 키.
SYNC_TABLES: dict[str, tuple[str, ...]] = {
    "annotations": ("id",),
    "user_term_states": ("term", "kind"),
    "reading_progress": ("paper_id", "section_idx"),
    "reading_position": ("paper_id",),
    "review_log": ("id",),
    "phrases": ("id",),
}


_IDENTIFIER = re.compile(r"^[a-z_]+$")


def check_name(identifier: str) -> str:
    """표·열 이름은 질의에 그대로 들어가므로 소문자와 밑줄만 허용한다."""
    if not _IDENTIFIER.match(identifier):
        raise ValueError(f"잘못된 이름: {identifier!r}")
    return identifier


def now_iso() -> str:
    return datetime.now(UTC).isoformat(timespec="seconds")


def new_id() -> str:
    """UUIDv7: 만든 시각 순서로 정렬된다."""
    return str(uuid.uuid7())


class Repository(ABC):
    """저장소의 공통 구현. 하위 클래스는 select/insert/upsert/update/delete/search만 만든다."""

    # ---- 기본 연산 ----
    @abstractmethod
    def select(
        self,
        table: str,
        where: dict[str, Any],
        *,
        order: str | None = None,
        limit: int | None = None,
        after: tuple[str, Any] | None = None,
    ) -> list[dict[str, Any]]:
        """where는 '같다' 조건(None은 is null, 목록은 그중 하나). after=(열, 값)은 '크다' 조건."""

    @abstractmethod
    def insert(self, table: str, row: dict[str, Any]) -> None: ...

    @abstractmethod
    def upsert(self, table: str, row: dict[str, Any], conflict: tuple[str, ...]) -> None: ...

    @abstractmethod
    def update(self, table: str, where: dict[str, Any], values: dict[str, Any]) -> None: ...

    @abstractmethod
    def delete(self, table: str, where: dict[str, Any]) -> None: ...

    @abstractmethod
    def search(self, user_id: str, query: str, limit: int) -> list[dict[str, Any]]:
        """search_index에서 낱말이 들어간 행 {kind, ref_id, paper_id, text}."""

    def close(self) -> None:  # noqa: B027 - 필요 없는 구현은 그냥 둔다
        pass

    def one(self, table: str, where: dict[str, Any]) -> dict[str, Any] | None:
        rows = self.select(table, where, limit=1)
        return rows[0] if rows else None

    # ---- 논문 ----
    @staticmethod
    def _paper(row: dict[str, Any]) -> Paper:
        sections = row.get("sections")
        return Paper(
            id=str(row["id"]),
            paper_key=row["paper_key"],
            source_kind=row["source_kind"],
            source_ref=row["source_ref"],
            title=row["title"],
            authors=row.get("authors") or [],
            license_url=row.get("license_url"),
            sections=None if sections is None else [Section(**s) for s in sections],
            section_headings=row.get("section_headings") or [],
            reference_items=row.get("reference_items") or [],
            owner_id=None if row.get("owner_id") is None else str(row["owner_id"]),
            created_at=str(row["created_at"]),
        )

    def upsert_paper(
        self,
        user_id: str,
        doc: ParsedDocument,
        *,
        paper_key: str,
        source_kind: str,
        source_ref: str,
        private: bool,
        store_sections: bool,
    ) -> Paper:
        """논문을 저장하고 내 목록에 넣는다. private(올린 PDF)는 올린 사람 것만 따로 둔다."""
        owner = user_id if private else None
        row = self.one("papers", {"paper_key": paper_key, "owner_id": owner})
        sections = [{"heading": s.heading, "markdown": s.markdown} for s in doc.sections]
        values = {
            "title": doc.title,
            "authors": doc.authors,
            "license_url": doc.license_url,
            "sections": sections if store_sections else None,
            "section_headings": [s.heading for s in doc.sections],
            "reference_items": doc.references,
        }
        if row is None:
            row = {
                "id": str(uuid.uuid4()),
                "paper_key": paper_key,
                "source_kind": source_kind,
                "source_ref": source_ref,
                "owner_id": owner,
                "created_at": now_iso(),
                **values,
            }
            self.insert("papers", row)
        else:
            # 다시 넣으면 새로 읽은 내용으로 갱신(파서가 좋아졌을 수 있다).
            self.update("papers", {"id": row["id"]}, values)
            row = {**row, **values}
        link = {"user_id": user_id, "paper_id": row["id"]}
        if self.one("user_papers", link) is None:
            self.insert("user_papers", {**link, "added_at": now_iso(), "last_read_at": None})
        return self._paper(row)

    def set_sections(self, paper_id: str, sections: list[Section]) -> None:
        """비어 있던 본문을 채운다(다시 받아 온 것을 저장해도 될 때)."""
        values = {
            "sections": [s.model_dump() for s in sections],
            "section_headings": [s.heading for s in sections],
        }
        self.update("papers", {"id": paper_id}, values)

    def link_existing(self, user_id: str, paper_key: str, *, private: bool = False) -> Paper | None:
        """이미 읽어 둔 논문이면 내 목록에 넣고 돌려준다(다시 받거나 읽지 않게)."""
        owner = user_id if private else None
        row = self.one("papers", {"paper_key": paper_key, "owner_id": owner})
        if row is None:
            return None
        link = {"user_id": user_id, "paper_id": row["id"]}
        if self.one("user_papers", link) is None:
            self.insert("user_papers", {**link, "added_at": now_iso(), "last_read_at": None})
        return self._paper(row)

    def get_paper(self, user_id: str, paper_id: str) -> Paper | None:
        """내 목록에 있는 논문만. 남의 논문은 없는 것처럼 None."""
        if self.one("user_papers", {"user_id": user_id, "paper_id": paper_id}) is None:
            return None
        row = self.one("papers", {"id": paper_id})
        if row is None:
            return None
        paper = self._paper(row)
        if paper.owner_id is not None and paper.owner_id != user_id:
            return None
        return paper

    def list_papers(self, user_id: str) -> list[PaperSummary]:
        links = self.select("user_papers", {"user_id": user_id}, order="added_at")
        # 논문마다 묻지 않고 한 번에 읽는다. Supabase에서는 질의 하나가 네트워크 왕복 하나다.
        ids = [str(link["paper_id"]) for link in links]
        papers = {str(r["id"]): self._paper(r) for r in self.select("papers", {"id": ids})}
        read = Counter(str(r["paper_id"]) for r in self.list_rows(user_id, "reading_progress"))
        summaries: list[PaperSummary] = []
        for link in reversed(links):
            paper = papers.get(str(link["paper_id"]))
            if paper is None or paper.owner_id not in (None, user_id):
                continue
            last = link.get("last_read_at")
            summaries.append(
                PaperSummary(
                    id=paper.id,
                    source_kind=paper.source_kind,
                    source_ref=paper.source_ref,
                    title=paper.title,
                    authors=paper.authors,
                    section_count=len(paper.section_headings),
                    read_count=read[paper.id],
                    added_at=str(link["added_at"]),
                    last_read_at=None if last is None else str(last),
                )
            )
        return summaries

    def unlink_paper(self, user_id: str, paper_id: str) -> bool:
        """내 목록에서만 뺀다. 본문·해설·표시는 남아서 다시 넣으면 그대로 보인다."""
        link = {"user_id": user_id, "paper_id": paper_id}
        if self.one("user_papers", link) is None:
            return False
        self.delete("user_papers", link)
        return True

    def touch_paper(self, user_id: str, paper_id: str) -> None:
        where = {"user_id": user_id, "paper_id": paper_id}
        self.update("user_papers", where, {"last_read_at": now_iso()})

    # ---- 해설 캐시(공유) ----
    @staticmethod
    def _record(row: dict[str, Any]) -> AnalysisRecord:
        return AnalysisRecord(
            paper_id=str(row["paper_id"]),
            section_idx=row["section_idx"],
            model=row["model"],
            prompt_version=row["prompt_version"],
            level=row["level"],
            terms=[TermOut(**t) for t in row["terms"]],
            phrases=[PhraseOut(**p) for p in row.get("phrases") or []],
            question=row.get("question"),
        )

    def get_cached_analysis(self, key: str) -> AnalysisRecord | None:
        """신고된 항목은 없는 것으로 봐서 다음에 다시 분석한다."""
        row = self.one("term_annotations", {"cache_key": key})
        if row is None or row.get("reported_at") is not None:
            return None
        return self._record(row)

    def save_analysis(self, key: str, record: AnalysisRecord) -> None:
        row = {"cache_key": key, "created_at": now_iso(), "reported_at": None}
        row.update(record.model_dump())
        self.upsert("term_annotations", row, ("cache_key",))

    def mark_reported(self, key: str) -> None:
        self.update("term_annotations", {"cache_key": key}, {"reported_at": now_iso()})

    def paper_analyses(self, paper_id: str) -> list[AnalysisRecord]:
        """한 논문의 유효한 해설들(오래된 것 먼저)."""
        rows = self.select("term_annotations", {"paper_id": paper_id}, order="created_at")
        return [self._record(row) for row in rows if row.get("reported_at") is None]

    # ---- 용어 표기 ----
    def add_alias(self, alias: str, canonical: str) -> None:
        if alias != canonical:
            self.upsert("term_aliases", {"alias": alias, "canonical": canonical}, ("alias",))

    def canonical_term(self, term: str) -> str:
        row = self.one("term_aliases", {"alias": term})
        return str(row["canonical"]) if row else term

    # ---- 동기화 행 ----
    def get_row(self, user_id: str, table: str, row: dict[str, Any]) -> dict[str, Any] | None:
        """동기화 테이블에서 자연 키가 같은 내 행."""
        where = {"user_id": user_id, **{k: row.get(k) for k in SYNC_TABLES[table]}}
        return self.one(table, where)

    def put_row(self, user_id: str, table: str, row: dict[str, Any]) -> None:
        """동기화 행을 덮어쓰고 변경 번호를 남긴다. 충돌 판단은 sync 서비스가 한다."""
        keys = SYNC_TABLES[table]
        stored = {**row, "user_id": user_id}
        conflict = keys if keys == ("id",) else ("user_id", *keys)
        self.upsert(table, stored, conflict)
        self.insert(
            "sync_changes",
            {
                "table_name": table,
                "row_id": "\x1f".join(str(row.get(k)) for k in keys),
                "user_id": user_id,
                "updated_at": row["updated_at"],
            },
        )

    def row_owner(self, table: str, row_id: str) -> str | None:
        """id가 기본 키인 테이블에서 그 id를 가진 사람(남의 행 덮어쓰기 방지)."""
        row = self.one(table, {"id": row_id})
        return None if row is None else str(row["user_id"])

    def changes_since(
        self, user_id: str, seq: int, limit: int
    ) -> tuple[list[tuple[str, dict[str, Any]]], int]:
        """seq 뒤에 바뀐 행의 현재 값과, 다음에 물을 번호."""
        changes = self.select(
            "sync_changes", {"user_id": user_id}, order="seq", limit=limit, after=("seq", seq)
        )
        latest: dict[tuple[str, str], int] = {}
        for change in changes:
            latest[(change["table_name"], change["row_id"])] = change["seq"]
        wanted: list[tuple[str, tuple[Any, ...]]] = []
        for (table, row_id), _ in sorted(latest.items(), key=lambda item: item[1]):
            keys = SYNC_TABLES[table]
            # 뒤에서부터 나눈다. 뒤쪽 열(kind, section_idx)은 정해진 값이지만 id에는 뭐든 온다.
            values: list[Any] = row_id.rsplit("\x1f", len(keys) - 1)
            if "section_idx" in keys:
                values[keys.index("section_idx")] = int(values[keys.index("section_idx")])
            wanted.append((table, tuple(values)))
        current = self._rows_by_key(user_id, wanted)
        rows: list[tuple[str, dict[str, Any]]] = []
        for table, key in wanted:
            where = dict(zip(SYNC_TABLES[table], key, strict=True))
            # 못 맞춘 것(대소문자만 다른 uuid 등)은 하나씩 다시 묻는다.
            row = current.get((table, key)) or self.one(table, {"user_id": user_id, **where})
            if row is not None:
                rows.append((table, {k: v for k, v in row.items() if k != "user_id"}))
        return rows, (changes[-1]["seq"] if changes else seq)

    def _rows_by_key(
        self, user_id: str, wanted: list[tuple[str, tuple[Any, ...]]]
    ) -> dict[tuple[str, tuple[Any, ...]], dict[str, Any]]:
        """표마다 한 번에 읽는다. 행마다 물으면 Supabase에서 첫 동기화가 수백 번 왕복한다."""
        found: dict[tuple[str, tuple[Any, ...]], dict[str, Any]] = {}
        for table in {table for table, _ in wanted}:
            keys = SYNC_TABLES[table]
            firsts = list(dict.fromkeys(key[0] for name, key in wanted if name == table))
            for row in self.select(table, {"user_id": user_id, keys[0]: firsts}):
                found[table, tuple(row[k] for k in keys)] = row
        return found

    def list_rows(self, user_id: str, table: str, **where: Any) -> list[dict[str, Any]]:
        """지우지 않은 내 행들."""
        return self.select(table, {"user_id": user_id, "deleted_at": None, **where})

    # ---- 알아/헷갈려/몰라 ----
    def list_term_states(self, user_id: str, kind: str | None = None) -> list[TermState]:
        where: dict[str, Any] = {"kind": kind} if kind else {}
        return [
            TermState(
                term=r["term"],
                kind=r["kind"],
                state=r["state"],
                source=r["source"],
                next_review_at=str(r["next_review_at"]) if r.get("next_review_at") else None,
            )
            for r in self.list_rows(user_id, "user_term_states", **where)
        ]

    # ---- 사용량·LLM 기록 ----
    def get_usage(self, user_id: str, day: str) -> int:
        row = self.one("usage_daily", {"user_id": user_id, "day": day})
        return int(row["llm_calls"]) if row else 0

    def incr_usage(self, user_id: str, day: str) -> int:
        count = self.get_usage(user_id, day) + 1
        self.upsert(
            "usage_daily",
            {"user_id": user_id, "day": day, "llm_calls": count},
            ("user_id", "day"),
        )
        return count

    def log_llm_call(self, record: LlmCall) -> None:
        self.insert("llm_calls", {**record.model_dump(), "created_at": now_iso()})

    def llm_call_count(self) -> int:
        return len(self.select("llm_calls", {}))

    # ---- 용어 등장·핵심 개념 ----
    def add_occurrences(self, user_id: str, paper_id: str, idx: int, terms: list[str]) -> None:
        for term in terms:
            row = {"user_id": user_id, "term": term, "paper_id": paper_id, "section_idx": idx}
            self.upsert("term_occurrences", row, ("user_id", "term", "paper_id", "section_idx"))

    def occurrences(self, user_id: str, term: str | None = None) -> list[dict[str, Any]]:
        where: dict[str, Any] = {"user_id": user_id}
        if term is not None:
            where["term"] = term
        return self.select("term_occurrences", where)

    def set_concepts(self, paper_id: str, concepts: list[tuple[str, float]]) -> None:
        self.delete("paper_concepts", {"paper_id": paper_id})
        for concept, weight in concepts:
            row = {"paper_id": paper_id, "concept": concept, "weight": weight}
            self.upsert("paper_concepts", row, ("paper_id", "concept"))

    def get_concepts(self, paper_id: str) -> list[tuple[str, float]]:
        rows = self.select("paper_concepts", {"paper_id": paper_id})
        return sorted(((r["concept"], r["weight"]) for r in rows), key=lambda c: -c[1])

    # ---- 신고·설명 연습·참고문헌 ----
    def add_report(self, user_id: str, cache_key: str, term: str, reason: str | None) -> None:
        self.insert(
            "explanation_reports",
            {
                "id": new_id(),
                "user_id": user_id,
                "cache_key": cache_key,
                "term": term,
                "reason": reason,
                "created_at": now_iso(),
            },
        )

    def add_explain_attempt(
        self, user_id: str, paper_id: str, idx: int, answer: str, feedback: str
    ) -> None:
        self.insert(
            "explain_attempts",
            {
                "id": new_id(),
                "user_id": user_id,
                "paper_id": paper_id,
                "section_idx": idx,
                "answer": answer,
                "feedback": feedback,
                "created_at": now_iso(),
            },
        )

    def list_explain_attempts(self, user_id: str, paper_id: str) -> list[dict[str, Any]]:
        where = {"user_id": user_id, "paper_id": paper_id}
        return self.select("explain_attempts", where, order="created_at")

    def get_reference(self, key: str) -> dict[str, Any] | None:
        return self.one("reference_cache", {"key": key})

    def put_reference(self, key: str, title: str | None, abstract: str | None) -> None:
        row = {"key": key, "title": title, "abstract": abstract, "fetched_at": now_iso()}
        self.upsert("reference_cache", row, ("key",))

    # ---- 검색 색인 ----
    def index_text(
        self, user_id: str, kind: str, ref_id: str, paper_id: str | None, text: str
    ) -> None:
        self.unindex(user_id, kind, ref_id)
        if text.strip():
            row = {"kind": kind, "ref_id": ref_id, "paper_id": paper_id, "user_id": user_id}
            self.insert("search_index", {**row, "text": text})

    def unindex(self, user_id: str, kind: str, ref_id: str) -> None:
        self.delete("search_index", {"user_id": user_id, "kind": kind, "ref_id": ref_id})

    # ---- 기기·설정 ----
    def get_setting(self, key: str) -> str | None:
        row = self.one("app_settings", {"key": key})
        return None if row is None else str(row["value"])

    def set_setting(self, key: str, value: str) -> None:
        self.upsert("app_settings", {"key": key, "value": value}, ("key",))

    def create_device(self, user_id: str, name: str, token_hash: str) -> Device:
        device = Device(id=new_id(), name=name, created_at=now_iso())
        row = {**device.model_dump(), "user_id": user_id, "token_hash": token_hash}
        self.insert("devices", row)
        return device

    def find_device(self, token_hash: str) -> dict[str, Any] | None:
        return self.one("devices", {"token_hash": token_hash})

    def touch_device(self, device_id: str) -> None:
        self.update("devices", {"id": device_id}, {"last_seen_at": now_iso()})

    def list_devices(self, user_id: str) -> list[Device]:
        rows = self.select("devices", {"user_id": user_id}, order="created_at")
        return [
            Device(
                id=r["id"],
                name=r["name"],
                created_at=str(r["created_at"]),
                last_seen_at=None if r.get("last_seen_at") is None else str(r["last_seen_at"]),
                revoked_at=None if r.get("revoked_at") is None else str(r["revoked_at"]),
            )
            for r in rows
        ]

    def revoke_device(self, user_id: str, device_id: str) -> bool:
        where = {"id": device_id, "user_id": user_id}
        if self.one("devices", where) is None:
            return False
        self.update("devices", where, {"revoked_at": now_iso()})
        return True
