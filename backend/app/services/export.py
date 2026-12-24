"""내 기록 내보내기(md, csv, Anki, JSON)와 JSON 다시 가져오기."""

import csv
import html
import io
from typing import Any

from pydantic import BaseModel, Field, ValidationError

from app.models import (
    AnalysisRecord,
    AppError,
    Index,
    IsoTime,
    NotFoundError,
    Paper,
    Section,
    SourceKind,
    SyncChange,
    TermOut,
)
from app.repo.base import SYNC_TABLES, Repository, now_iso
from app.services.papers import may_store_body
from app.sync.service import apply_change

EXPORT_VERSION = 1
_EXTRA_TABLES = ("term_occurrences", "explain_attempts")
# 논문 ID는 우리가 uuid4로 만든다. Postgres의 uuid 열에는 다른 모양이 들어가지 않는다.
_PAPER_ID = r"^[0-9a-fA-F]{8}-(?:[0-9a-fA-F]{4}-){3}[0-9a-fA-F]{12}$"


class BadImportError(AppError):
    status = 422
    code = "BAD_IMPORT"


class _PaperRow(BaseModel):
    # 가져온 값이 그대로 저장되니, 읽을 때 깨지지 않을 모양인지 여기서 확인한다.
    id: str = Field(pattern=_PAPER_ID)
    paper_key: str
    source_kind: SourceKind
    source_ref: str
    title: str
    authors: list[str]
    license_url: str | None = None
    sections: list[Section] | None = None
    section_headings: list[str]
    reference_items: list[str] = []
    owner_id: str | None = None
    created_at: IsoTime
    added_at: IsoTime
    last_read_at: IsoTime | None = None


class _AnalysisRow(AnalysisRecord):
    cache_key: str
    created_at: IsoTime
    reported_at: IsoTime | None = None


class _Occurrence(BaseModel):
    term: str
    paper_id: str
    section_idx: Index


class _Attempt(BaseModel):
    id: str
    paper_id: str
    section_idx: Index
    answer: str
    feedback: str
    created_at: IsoTime


class ExportData(BaseModel):
    version: int
    exported_at: str
    papers: list[_PaperRow]
    analyses: list[_AnalysisRow]
    aliases: list[dict[str, str]]
    tables: dict[str, list[dict[str, Any]]]


def export_json(repo: Repository, user_id: str) -> dict[str, Any]:
    """기기 정보·토큰·사용량은 빼고, 다시 가져오면 같아지는 데 필요한 것 전부."""
    papers: list[dict[str, Any]] = []
    analyses: list[dict[str, Any]] = []
    for link in repo.select("user_papers", {"user_id": user_id}, order="added_at"):
        row = repo.one("papers", {"id": link["paper_id"]})
        if row is None:
            continue
        papers.append({**row, "added_at": link["added_at"], "last_read_at": link["last_read_at"]})
        analyses += repo.select("term_annotations", {"paper_id": row["id"]}, order="created_at")
    tables: dict[str, list[dict[str, Any]]] = {}
    for table in (*SYNC_TABLES, *_EXTRA_TABLES):
        rows = repo.select(table, {"user_id": user_id})
        for row in rows:
            row.pop("user_id", None)
        tables[table] = sorted(rows, key=lambda r: sorted((k, str(v)) for k, v in r.items()))
    data = ExportData(
        version=EXPORT_VERSION,
        exported_at=now_iso(),
        papers=[_PaperRow.model_validate(p) for p in sorted(papers, key=lambda p: p["id"])],
        analyses=sorted(
            (_AnalysisRow.model_validate(a) for a in analyses), key=lambda a: a.cache_key
        ),
        aliases=sorted(repo.select("term_aliases", {}), key=lambda a: a["alias"]),
        tables=tables,
    )
    return data.model_dump()


def _import_paper(repo: Repository, user_id: str, paper: _PaperRow, app_mode: str) -> str | None:
    """논문을 넣고 이 DB에서의 id를 돌려준다."""
    row = paper.model_dump(exclude={"added_at", "last_read_at"})
    # 올린 PDF는 올린 사람 것, arXiv는 함께 쓴다(파일에 적힌 주인은 믿지 않는다).
    row["owner_id"] = user_id if paper.source_kind == "pdf" else None
    if not may_store_body(app_mode, paper.source_kind, paper.license_url):
        row["sections"] = None  # 로컬에서 내보낸 본문을 클라우드에 옮겨 담지 않는다.
    existing = repo.one("papers", {"paper_key": row["paper_key"], "owner_id": row["owner_id"]})
    if existing is None:
        if repo.one("papers", {"id": paper.id}) is not None:
            return None  # 같은 id의 다른 논문(남의 것)은 덮어쓰지 않는다.
        repo.insert("papers", row)
        paper_id = paper.id
    else:
        paper_id = str(existing["id"])
    link = {"user_id": user_id, "paper_id": paper_id}
    if repo.one("user_papers", link) is None:
        repo.insert(
            "user_papers",
            {**link, "added_at": paper.added_at, "last_read_at": paper.last_read_at},
        )
    return paper_id


def import_json(repo: Repository, user_id: str, raw: Any, *, app_mode: str) -> dict[str, int]:
    """내보낸 JSON을 합친다. 충돌은 동기화와 같은 규칙이라 두 번 가져와도 같다."""
    try:
        data = ExportData.model_validate(raw)
        occurrences = [
            _Occurrence.model_validate(r) for r in data.tables.get("term_occurrences", [])
        ]
        attempts = [_Attempt.model_validate(r) for r in data.tables.get("explain_attempts", [])]
    except ValidationError as error:
        raise BadImportError("HoverPaper에서 내보낸 JSON이 아니에요.") from error
    if data.version != EXPORT_VERSION:
        raise BadImportError("지원하지 않는 내보내기 버전이에요.")

    ids: dict[str, str] = {}
    for paper in data.papers:
        new_paper_id = _import_paper(repo, user_id, paper, app_mode)
        if new_paper_id is not None:
            ids[paper.id] = new_paper_id
    for alias in data.aliases:
        repo.add_alias(alias.get("alias", ""), alias.get("canonical", ""))
    for analysis in data.analyses:
        if analysis.paper_id not in ids:
            continue
        if repo.one("term_annotations", {"cache_key": analysis.cache_key}) is None:
            row = analysis.model_dump()
            repo.insert("term_annotations", {**row, "paper_id": ids[analysis.paper_id]})

    applied = skipped = 0
    for table in SYNC_TABLES:
        for row in data.tables.get(table, []):
            if row.get("paper_id") in ids:
                row = {**row, "paper_id": ids[row["paper_id"]]}
            changed, reason = apply_change(repo, user_id, SyncChange(table=table, row=row))
            applied += changed
            skipped += reason is not None
    for item in occurrences:
        if item.paper_id in ids:
            repo.add_occurrences(user_id, ids[item.paper_id], item.section_idx, [item.term])
    for attempt in attempts:
        if attempt.paper_id in ids and repo.one("explain_attempts", {"id": attempt.id}) is None:
            row = attempt.model_dump()
            repo.insert(
                "explain_attempts", {**row, "user_id": user_id, "paper_id": ids[attempt.paper_id]}
            )
    return {"papers": len(ids), "rows": applied, "skipped": skipped}


# ---- 사람이 읽는 형식 ----
def _paper_terms(repo: Repository, paper_id: str) -> list[TermOut]:
    terms: dict[str, TermOut] = {}
    for record in repo.paper_analyses(paper_id):
        for term in record.terms:
            terms[repo.canonical_term(term.term.lower())] = term  # 뒤(최신)가 덮는다.
    return [terms[key] for key in sorted(terms)]


def _states(repo: Repository, user_id: str) -> dict[str, str]:
    labels = {"known": "알아", "fuzzy": "헷갈려", "unknown": "몰라"}
    return {s.term: labels[s.state] for s in repo.list_term_states(user_id)}


def _one_line(text: str) -> str:
    return " ".join(text.split())


def paper_markdown(repo: Repository, user_id: str, paper: Paper) -> str:
    lines = [f"# {paper.title}", ""]
    if paper.authors:
        lines += [", ".join(paper.authors), ""]
    annotations = sorted(
        repo.list_rows(user_id, "annotations", paper_id=paper.id), key=lambda a: a["page"]
    )
    highlights = [a for a in annotations if a["kind"] == "highlight" and a.get("quote")]
    if highlights:
        lines += ["## 형광펜", ""]
        lines += [f"- (p.{a['page'] + 1}) {_one_line(a['quote'])}" for a in highlights]
        lines.append("")
    notes = [a for a in annotations if a["kind"] == "note" and isinstance(a["geometry"], dict)]
    if notes:
        lines += ["## 메모", ""]
        lines += [
            f"- (p.{a['page'] + 1}) {_one_line(a['geometry'].get('text', ''))}" for a in notes
        ]
        lines.append("")
    terms = _paper_terms(repo, paper.id)
    if terms:
        states = _states(repo, user_id)
        lines += ["## 용어", ""]
        for term in terms:
            state = states.get(repo.canonical_term(term.term.lower()))
            mark = f" [{state}]" if state else ""
            lines.append(f"- **{term.term}**{mark}: {_one_line(term.short_def)}")
        lines.append("")
    return "\n".join(lines)


def _anki(value: str) -> str:
    return html.escape(_one_line(value), quote=False)


def _safe_cell(value: str) -> str:
    # 스프레드시트가 =, + 로 시작하는 칸을 수식으로 실행하지 않게 한다.
    return f"'{value}" if value[:1] in ("=", "+", "-", "@", "\t") else value


def _vocabulary(repo: Repository, user_id: str) -> list[dict[str, str]]:
    states = _states(repo, user_id)
    rows: dict[str, dict[str, str]] = {}
    for summary in repo.list_papers(user_id):
        for term in _paper_terms(repo, summary.id):
            name = repo.canonical_term(term.term.lower())
            rows.setdefault(
                name,
                {
                    "term": term.term,
                    "kind": term.kind,
                    "state": states.get(name, ""),
                    "short_def": _one_line(term.short_def),
                    "in_paper": _one_line(term.in_paper),
                    "paper_title": _one_line(summary.title),
                },
            )
    return [rows[key] for key in sorted(rows)]


def export_text(repo: Repository, user_id: str, kind: str) -> str:
    if kind == "md":
        papers = [repo.get_paper(user_id, p.id) for p in repo.list_papers(user_id)]
        return "\n".join(paper_markdown(repo, user_id, p) for p in papers if p is not None)
    rows = _vocabulary(repo, user_id)
    if kind == "csv":
        buffer = io.StringIO()
        writer = csv.writer(buffer)
        columns = ["term", "kind", "state", "short_def", "in_paper", "paper_title"]
        writer.writerow(columns)
        writer.writerows([_safe_cell(row[c]) for c in columns] for row in rows)
        return buffer.getvalue()
    if kind == "anki":  # 탭 구분: 앞면 <TAB> 뒷면. HTML로 읽히므로 <, >, &는 바꿔 둔다.
        return "".join(
            "\t".join(
                (
                    _anki(r["term"]),
                    f"{_anki(r['short_def'])}<br>{_anki(r['in_paper'])}",
                )
            )
            + "\n"
            for r in rows
        )
    raise NotFoundError("지원하지 않는 내보내기 형식이에요.")
