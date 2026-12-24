"""push 적용·충돌 규칙·pull. 규칙 표는 docs/spec/19-apps-sync.md."""

from typing import Any, Literal

from pydantic import BaseModel, Field, ValidationError

from app.models import (
    Grade,
    Index,
    IsoTime,
    KnowState,
    ReviewKind,
    StateSource,
    SyncChange,
    SyncPullResponse,
    SyncPushResponse,
    SyncRejected,
    TermKind,
    TermState,
)
from app.repo.base import SYNC_TABLES, Repository, new_id
from app.sync.clock import TIMESTAMP, Clock

PULL_LIMIT = 500
_MAX_GEOMETRY_ITEMS = 20_000


class _Row(BaseModel):
    """모든 동기화 행의 공통 열."""

    id: str = Field(min_length=1, max_length=64)
    updated_at: str = Field(pattern=TIMESTAMP.pattern)
    device_id: str = Field(min_length=1, max_length=80)
    deleted_at: str | None = None


class _Annotation(_Row):
    paper_id: str
    page: Index
    kind: Literal["highlight", "ink", "note"]
    color: str | None = Field(default=None, max_length=32)
    quote: str | None = Field(default=None, max_length=5000)
    geometry: list[Any] | dict[str, Any] = Field(max_length=_MAX_GEOMETRY_ITEMS)
    source: Literal["app", "import"] = "app"


class _TermStateRow(_Row):
    term: str = Field(min_length=1, max_length=200)
    kind: TermKind
    state: KnowState
    source: StateSource = "button"
    next_review_at: IsoTime | None = None
    review_count: Index = 0


class _Progress(_Row):
    paper_id: str
    section_idx: Index
    read_at: IsoTime


class _Position(_Row):
    paper_id: str
    page: Index | None = None
    section_idx: Index | None = None
    scroll: float | None = Field(default=None, allow_inf_nan=False)


class _Review(_Row):
    term: str = Field(min_length=1, max_length=200)
    kind: ReviewKind
    grade: Grade
    answer: str | None = Field(default=None, max_length=5000)
    reviewed_at: str


class _Phrase(_Row):
    phrase: str = Field(min_length=1, max_length=300)
    meaning: str | None = Field(default=None, max_length=2000)
    example: str | None = Field(default=None, max_length=2000)
    paper_id: str | None = None


ROW_MODELS: dict[str, type[_Row]] = {
    "annotations": _Annotation,
    "user_term_states": _TermStateRow,
    "reading_progress": _Progress,
    "reading_position": _Position,
    "review_log": _Review,
    "phrases": _Phrase,
}


def normalize_term(repo: Repository, term: str) -> str:
    # NUL은 어느 저장소에나 남기지 않는다. 저장한 뒤 같은 이름으로 다시 찾아야 한다.
    return repo.canonical_term(" ".join(term.replace("\x00", "").split()).lower())


def _wins(table: str, incoming: dict[str, Any], existing: dict[str, Any] | None) -> bool:
    """받은 행이 저장된 행을 대신해야 하는가."""
    if existing is None:
        return True
    if table == "review_log":
        return False  # 추가만 한다.
    if table == "user_term_states" and existing.get("deleted_at") is None:
        sources = (existing.get("source"), incoming.get("source"))
        # 버튼으로 직접 고른 상태는 펜 밑줄의 자동 '헷갈려'보다 우선(시각과 무관).
        if sources == ("button", "pen"):
            return False
        if sources == ("pen", "button"):
            return True
    return str(incoming["updated_at"]) > str(existing["updated_at"])


def _index(repo: Repository, user_id: str, table: str, row: dict[str, Any]) -> None:
    """전체 검색용 색인. 지운 것은 뺀다."""
    if table == "annotations":
        text = row.get("quote") or ""
        if row["kind"] == "note" and isinstance(row.get("geometry"), dict):
            text = f"{text} {row['geometry'].get('text', '')}"
        kind = "highlight" if row["kind"] != "note" else "note"
    elif table == "phrases":
        text = f"{row['phrase']} {row.get('meaning') or ''}"
        kind = "phrase"
    else:
        return
    if row.get("deleted_at") is not None:
        text = ""
    repo.index_text(user_id, kind, row["id"], row.get("paper_id"), text)


def apply_change(repo: Repository, user_id: str, change: SyncChange) -> tuple[bool, str | None]:
    """한 건을 적용한다. (바뀌었는가, 거절 이유)."""
    model = ROW_MODELS.get(change.table)
    if model is None:
        return False, "UNKNOWN_TABLE"
    try:
        row = model.model_validate(change.row).model_dump()
    except ValidationError:
        return False, "INVALID_ROW"
    table = change.table
    paper_id = row.get("paper_id")
    if paper_id is not None and repo.get_paper(user_id, paper_id) is None:
        return False, "NO_PAPER"
    if SYNC_TABLES[table] == ("id",):
        owner = repo.row_owner(table, row["id"])
        if owner is not None and owner != user_id:
            return False, "NOT_YOURS"
    if table in ("user_term_states", "review_log"):
        row["term"] = normalize_term(repo, row["term"])
    existing = repo.get_row(user_id, table, row)
    if not _wins(table, row, existing):
        return False, None
    repo.put_row(user_id, table, row)
    _index(repo, user_id, table, row)
    return True, None


def push(repo: Repository, user_id: str, changes: list[SyncChange]) -> SyncPushResponse:
    applied = 0
    rejected: list[SyncRejected] = []
    for change in changes:
        changed, reason = apply_change(repo, user_id, change)
        applied += changed
        if reason:
            rejected.append(
                SyncRejected(table=change.table, id=str(change.row.get("id", "")), reason=reason)
            )
    return SyncPushResponse(applied=applied, rejected=rejected)


def pull(repo: Repository, user_id: str, since: int, limit: int = PULL_LIMIT) -> SyncPullResponse:
    rows, next_seq = repo.changes_since(user_id, since, limit)
    changes = [SyncChange(table=table, row=row) for table, row in rows]
    return SyncPullResponse(changes=changes, next=next_seq)


def set_term_state(
    repo: Repository,
    clock: Clock,
    user_id: str,
    term: str,
    kind: TermKind,
    state: KnowState,
) -> TermState:
    """서버에 바로 저장하는 '알아/헷갈려/몰라' 버튼."""
    name = normalize_term(repo, term)
    existing = repo.get_row(user_id, "user_term_states", {"term": name, "kind": kind})
    if existing is not None:
        clock.receive(str(existing["updated_at"]))
    row = {
        "id": existing["id"] if existing else new_id(),
        "term": name,
        "kind": kind,
        "state": state,
        "source": "button",
        "next_review_at": existing.get("next_review_at") if existing else None,
        "review_count": existing.get("review_count", 0) if existing else 0,
        "updated_at": clock.now(),
        "device_id": clock.device_id,
        "deleted_at": None,
    }
    repo.put_row(user_id, "user_term_states", row)
    return TermState(
        term=name,
        kind=kind,
        state=state,
        source="button",
        next_review_at=row["next_review_at"],
    )
