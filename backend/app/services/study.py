"""공부 기록 모으기: 단어장(복습 간격·퀴즈·준비도는 M10에서 더한다)."""

from app.models import VocabEntry
from app.repo.base import Repository


def vocabulary(repo: Repository, user_id: str) -> list[VocabEntry]:
    """내가 본 용어와 상태를 지정한 용어를 모은다. 뜻은 최근에 본 해설의 것을 쓴다."""
    papers: dict[str, set[str]] = {}
    for row in repo.occurrences(user_id):
        papers.setdefault(row["term"], set()).add(str(row["paper_id"]))
    titles: dict[str, str] = {}
    found: dict[str, VocabEntry] = {}
    for paper_id in sorted({p for ids in papers.values() for p in ids}):
        paper = repo.get_paper(user_id, paper_id)
        if paper is None:
            continue
        titles[paper_id] = paper.title
        for record in repo.paper_analyses(paper_id):
            for term in record.terms:
                name = repo.canonical_term(term.term.lower())
                found[name] = VocabEntry(
                    term=term.term,
                    kind=term.kind,
                    short_def=term.short_def,
                    in_paper=term.in_paper,
                )
    states = {s.term: s for s in repo.list_term_states(user_id)}
    entries: list[VocabEntry] = []
    for name in sorted(set(papers) | set(states)):
        state = states.get(name)
        entry = found.get(name)
        if entry is None:
            # 펜으로 밑줄만 친 낱말은 해설이 없다.
            entry = VocabEntry(term=name, kind=state.kind if state else "term")
        seen = sorted(titles[p] for p in papers.get(name, set()) if p in titles)
        entries.append(
            entry.model_copy(
                update={
                    "state": state.state if state else None,
                    "paper_count": len(seen),
                    "paper_titles": seen,
                }
            )
        )
    return entries
