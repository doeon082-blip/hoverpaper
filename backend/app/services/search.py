"""내 기록 전체 검색: 밑줄 글자·메모·용어·학술 표현."""

from app.models import Paper, SearchHit
from app.repo.base import Repository

LIMIT = 30


def search(repo: Repository, user_id: str, query: str) -> list[SearchHit]:
    query = " ".join(query.split())
    if not query:
        return []
    papers: dict[str, Paper | None] = {}
    hits: list[SearchHit] = []
    # 목록에서 뺀 논문의 줄이 섞일 수 있어 넉넉히 가져온다.
    for row in repo.search(user_id, query, LIMIT * 3):
        paper_id = row["paper_id"]
        if not paper_id:
            continue
        if paper_id not in papers:
            papers[paper_id] = repo.get_paper(user_id, paper_id)
        paper = papers[paper_id]
        if paper is None:
            continue
        hit = SearchHit(
            kind=row["kind"],
            ref_id=row["ref_id"],
            paper_id=paper_id,
            paper_title=paper.title,
            text=row["text"],
        )
        if hit.kind == "term":
            name = hit.ref_id.split(":", 1)[-1]
            seen = [
                int(o["section_idx"])
                for o in repo.occurrences(user_id, name)
                if str(o["paper_id"]) == paper_id
            ]
            hit.section_idx = min(seen, default=None)
        elif hit.kind in ("highlight", "note"):
            mark = repo.one("annotations", {"id": hit.ref_id, "user_id": user_id})
            hit.page = None if mark is None else int(mark["page"])
        hits.append(hit)
        if len(hits) >= LIMIT:
            break
    return hits
