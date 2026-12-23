"""공부 기록 모으기: 단어장, 복습 일정(FSRS), 퀴즈, 요약 숫자, 학술 표현.

복습 날짜는 저장하지 않고 복습 기록(review_log)을 매번 처음부터 다시 돌려 구한다.
기록은 추가만 하므로 여러 기기에서 복습해도 동기화 충돌이 없다.
"""

import hashlib
import random
import re
import uuid
from collections import defaultdict
from collections.abc import Callable
from datetime import UTC, date, datetime, timedelta
from typing import Any

from fsrs import Card, Rating, Scheduler

from app.models import (
    Grade,
    Paper,
    PhraseEntry,
    PhraseOut,
    QuizItem,
    ReviewKind,
    StudyCard,
    StudyStats,
    SyncChange,
    VocabEntry,
)
from app.repo.base import Repository, new_id, now_iso
from app.sync import service as sync_service
from app.sync.clock import Clock

# 흔들기(fuzz)를 끄면 같은 기록에서 항상 같은 날짜가 나온다.
SCHEDULER = Scheduler(enable_fuzzing=False)
_RATING = {"again": Rating.Again, "hard": Rating.Hard, "good": Rating.Good}
MAX_SAME_PAPER = 3
QUIZ_WRONG_CHOICES = 3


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
                old = found.get(name) or VocabEntry(term=term.term, kind=term.kind)
                # 나중 해설에 예문이 없어도 앞에서 받은 예문은 남긴다.
                found[name] = VocabEntry(
                    term=term.term,
                    kind=term.kind,
                    short_def=term.short_def,
                    in_paper=term.in_paper,
                    analogy=term.analogy or old.analogy,
                    pronunciation=term.pronunciation or old.pronunciation,
                    example=term.example or old.example,
                    evidence=term.evidence if term.evidence_ok else old.evidence,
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
                    "key": name,  # 해설이 약어만 썼어도 상태·복습은 정식 이름으로 잇는다.
                    "state": state.state if state else None,
                    "paper_count": len(seen),
                    "paper_titles": seen,
                }
            )
        )
    return entries


# ---- 학술 영어 표현 ----
def collect_phrases(
    repo: Repository, clock: Clock, user_id: str, paper_id: str, phrases: list[PhraseOut]
) -> None:
    """분석에서 나온 표현을 내 모음에 더한다. 이미 있거나 지운 표현은 건드리지 않는다."""
    for phrase in phrases:
        key = " ".join(phrase.phrase.split())
        if not key:
            continue
        row_id = str(uuid.uuid5(uuid.NAMESPACE_URL, f"{user_id}\x1f{key.lower()}"))
        if repo.row_owner("phrases", row_id) is not None:
            continue
        row = {
            "id": row_id,
            "phrase": key,
            "meaning": phrase.meaning,
            "example": phrase.example,
            "paper_id": paper_id,
            "updated_at": clock.now(),
            "device_id": clock.device_id,
        }
        sync_service.apply_change(repo, user_id, SyncChange(table="phrases", row=row))


def _my_papers(repo: Repository, user_id: str) -> Callable[[object], Paper | None]:
    """내 목록에 있는 논문 찾기(같은 것은 한 번만 읽는다). 목록에서 뺀 논문은 None."""
    found: dict[str, Paper | None] = {}

    def paper(paper_id: object) -> Paper | None:
        if paper_id is None:
            return None
        key = str(paper_id)
        if key not in found:
            found[key] = repo.get_paper(user_id, key)
        return found[key]

    return paper


def phrase_entries(repo: Repository, user_id: str) -> list[PhraseEntry]:
    mine = _my_papers(repo, user_id)
    entries: list[PhraseEntry] = []
    for row in repo.list_rows(user_id, "phrases"):
        paper = mine(row.get("paper_id"))
        entries.append(
            PhraseEntry(
                id=row["id"],
                phrase=row["phrase"],
                meaning=row.get("meaning") or "",
                example=row.get("example"),
                paper_id=paper.id if paper else None,
                paper_title=paper.title if paper else "",
            )
        )
    return sorted(entries, key=lambda e: e.phrase.lower())


# ---- 복습 일정 ----
def _time(text: str) -> datetime | None:
    try:
        value = datetime.fromisoformat(text)
    except ValueError:
        return None
    return value.replace(tzinfo=UTC) if value.tzinfo is None else value.astimezone(UTC)


def next_due(reviews: list[tuple[str, str]]) -> datetime | None:
    """(등급, 복습 시각) 기록으로 다음 복습 시각. 기록이 없으면 None(=지금)."""
    timed = sorted((at, grade) for grade, text in reviews if (at := _time(text)) is not None)
    if not timed:
        return None
    card = Card(card_id=1)
    for at, grade in timed:
        card, _ = SCHEDULER.review_card(card, _RATING[grade], at)
    return card.due


def _history(repo: Repository, user_id: str) -> dict[tuple[str, str], list[dict[str, Any]]]:
    """(열쇠, 종류)별 복습 기록(오래된 것 먼저)."""
    found: defaultdict[tuple[str, str], list[dict[str, Any]]] = defaultdict(list)
    rows = repo.list_rows(user_id, "review_log")
    for row in sorted(rows, key=lambda r: str(r["reviewed_at"])):
        found[(row["term"], row["kind"])].append(row)
    return dict(found)


def _question_card(repo: Repository, user_id: str, key: str) -> StudyCard | None:
    """q:<논문>:<섹션> 열쇠를 그 섹션의 이해 확인 질문 카드로."""
    parts = key.split(":")
    if len(parts) != 3 or parts[0] != "q" or not parts[2].isdigit():
        return None
    paper = repo.get_paper(user_id, parts[1])
    if paper is None:
        return None
    idx = int(parts[2])
    questions = [
        r.question for r in repo.paper_analyses(paper.id) if r.section_idx == idx and r.question
    ]
    if not questions:
        return None
    heading = paper.section_headings[idx] if idx < len(paper.section_headings) else ""
    return StudyCard(
        term=key,
        kind="question",
        front=questions[-1],
        back=f"'{heading}' 섹션을 다시 확인해 보세요.",
        paper_id=paper.id,
        paper_title=paper.title,
        section_idx=idx,
    )


def _candidates(
    repo: Repository, user_id: str, history: dict[tuple[str, str], list[dict[str, Any]]]
) -> list[StudyCard]:
    """복습 대상: 헷갈려·몰라 용어, 모은 표현, 한 번이라도 틀린 질문."""
    words = {e.key: e for e in vocabulary(repo, user_id)}
    mine = _my_papers(repo, user_id)
    # 카드의 링크와 제목은 같은 논문이어야 한다: 처음 본 곳 가운데 아직 목록에 있는 것.
    where: dict[str, tuple[Paper, int]] = {}
    for row in repo.occurrences(user_id):
        if row["term"] not in where and (seen_in := mine(row["paper_id"])):
            where[row["term"]] = (seen_in, int(row["section_idx"]))
    cards: list[StudyCard] = []
    for state in repo.list_term_states(user_id):
        if state.state == "known":
            continue
        entry = words.get(state.term) or words.get(repo.canonical_term(state.term))
        paper, idx = where.get(state.term, (None, None))
        cards.append(
            StudyCard(
                term=state.term,
                kind=state.kind,
                front=entry.term if entry else state.term,
                back=entry.short_def if entry else "",
                detail=entry.in_paper if entry else "",
                paper_id=paper.id if paper else None,
                paper_title=paper.title if paper else "",
                section_idx=idx,
            )
        )
    for phrase in phrase_entries(repo, user_id):
        cards.append(
            StudyCard(
                term=phrase.phrase.lower(),
                kind="phrase",
                front=phrase.phrase,
                back=phrase.meaning,
                detail=phrase.example or "",
                paper_id=phrase.paper_id,
                paper_title=phrase.paper_title,
            )
        )
    for (key, kind), rows in history.items():
        if kind == "question" and any(r["grade"] == "again" for r in rows):
            card = _question_card(repo, user_id, key)
            if card:
                cards.append(card)
    return cards


def mix(cards: list[StudyCard]) -> list[StudyCard]:
    """급한 순서를 지키되 같은 논문 카드가 3장 넘게 이어지지 않게 섞는다."""
    waiting = list(cards)
    mixed: list[StudyCard] = []
    while waiting:
        recent = {c.paper_id for c in mixed[-MAX_SAME_PAPER:]}
        crowded = len(mixed) >= MAX_SAME_PAPER and len(recent) == 1
        pick = next(
            (i for i, c in enumerate(waiting) if not (crowded and c.paper_id in recent)),
            0,  # 남은 것이 그 논문뿐이면 어쩔 수 없이 잇는다.
        )
        mixed.append(waiting.pop(pick))
    return mixed


def due_cards(
    repo: Repository, user_id: str, limit: int, now: datetime | None = None
) -> list[StudyCard]:
    now = now or datetime.now(UTC)
    history = _history(repo, user_id)
    due: list[tuple[datetime, StudyCard]] = []
    for card in _candidates(repo, user_id, history):
        rows = history.get((card.term, card.kind), [])
        at = next_due([(r["grade"], str(r["reviewed_at"])) for r in rows])
        if at is not None and at > now:
            continue
        wrong = next((r["answer"] for r in rows if r["grade"] == "again" and r["answer"]), None)
        update = {"wrong_answer": wrong, "due_at": at.isoformat() if at else None}
        # 한 번도 안 본 카드는 밀린 카드 뒤에 둔다.
        due.append((at or now, card.model_copy(update=update)))
    due.sort(key=lambda pair: (pair[0], pair[1].front.lower()))
    return mix([card for _, card in due])[:limit]


def review(
    repo: Repository,
    clock: Clock,
    user_id: str,
    term: str,
    kind: ReviewKind,
    grade: Grade,
    answer: str | None = None,
) -> str:
    """복습 결과를 남기고 다음 복습 시각을 돌려준다."""
    row_id = new_id()
    row = {
        "id": row_id,
        "term": term,
        "kind": kind,
        "grade": grade,
        "answer": answer,
        "reviewed_at": now_iso(),
        "updated_at": clock.now(),
        "device_id": clock.device_id,
    }
    sync_service.apply_change(repo, user_id, SyncChange(table="review_log", row=row))
    name = sync_service.normalize_term(repo, term)
    rows = _history(repo, user_id).get((name, kind), [])
    due = next_due([(r["grade"], str(r["reviewed_at"])) for r in rows])
    assert due is not None  # 방금 한 건을 넣었다.
    return due.isoformat()


# ---- 퀴즈 ----
def _plain(text: str) -> str:
    return " ".join(text.split()).strip(" .").lower()


# 문장 부호 없는 짧은 이름표만 뗀다("3:1"처럼 붙여 쓴 쌍점은 그대로).
_LABEL = re.compile(r"^[^:：.!?。]{1,30}(?:：\s*|:\s+)(?=\S)")


def gloss(short_def: str) -> str:
    """퀴즈 보기에 쓸 뜻. 모델이 앞에 붙인 "파인튜닝: "이 남으면 보기만 보고 정답을 안다."""
    return _LABEL.sub("", short_def, count=1)


def quiz(repo: Repository, user_id: str, limit: int) -> list[QuizItem]:
    """용어 → 뜻 고르기. 오답 보기는 다른 용어의 뜻이라 모델을 부르지 않는다."""
    entries = [e for e in vocabulary(repo, user_id) if e.short_def]
    entries.sort(key=lambda e: (e.state == "known", e.state is None, e.term.lower()))
    items: list[QuizItem] = []
    for entry in entries:
        answer = gloss(entry.short_def)
        right = _plain(answer)
        same_paper: dict[str, str] = {}
        others: dict[str, str] = {}
        for other in entries:
            text = _plain(gloss(other.short_def))
            if text == right or other.term.lower() == entry.term.lower():
                continue
            target = same_paper if set(other.paper_titles) & set(entry.paper_titles) else others
            target.setdefault(text, gloss(other.short_def))
        # 같은 용어라면 늘 같은 순서(다시 열어도 문제가 바뀌지 않게).
        order = random.Random(hashlib.sha256(entry.term.lower().encode()).digest())
        pool = order.sample(list(same_paper.values()), len(same_paper))
        pool += order.sample(list(others.values()), len(others))
        if not pool:
            continue
        choices = [answer, *pool[:QUIZ_WRONG_CHOICES]]
        order.shuffle(choices)
        items.append(
            QuizItem(
                term=entry.term,
                key=entry.key,
                kind=entry.kind,
                choices=choices,
                answer=choices.index(answer),
                paper_title=entry.paper_titles[0] if entry.paper_titles else "",
            )
        )
        if len(items) >= limit:
            break
    return items


# ---- 요약 숫자 ----
def _local_day(text: str) -> date | None:
    at = _time(text)
    return at.astimezone().date() if at else None  # 사용자가 있는 곳의 날짜


def _share(good: int, total: int) -> float | None:
    return round(good / total, 3) if total else None


def stats(repo: Repository, user_id: str, now: datetime | None = None) -> StudyStats:
    now = now or datetime.now(UTC)
    today = now.astimezone().date()
    reviews = repo.list_rows(user_id, "review_log")
    week = now - timedelta(days=7)
    answers = [
        r
        for r in reviews
        if r["kind"] == "question" and (at := _time(str(r["reviewed_at"]))) and at >= week
    ]
    cards = [r for r in reviews if r["kind"] != "question"]

    first_seen: dict[str, datetime] = {}
    for row in cards:
        at = _time(str(row["reviewed_at"]))
        if at and (row["term"] not in first_seen or at < first_seen[row["term"]]):
            first_seen[row["term"]] = at
    spans: list[float] = []
    for row in repo.list_rows(user_id, "user_term_states"):
        start = first_seen.get(row["term"])
        if row["state"] == "known" and start is not None:
            # updated_at은 "밀리초-카운터-기기" 모양이다.
            marked = datetime.fromtimestamp(int(str(row["updated_at"])[:13]) / 1000, UTC)
            if marked >= start:
                spans.append((marked - start).total_seconds() / 86400)

    read = repo.list_rows(user_id, "reading_progress")
    read_days = [_local_day(str(r["read_at"])) for r in read]
    active = {d for d in read_days if d} | {
        d for r in reviews if (d := _local_day(str(r["reviewed_at"])))
    }
    # 오늘 아직 안 했어도 어제까지 이어졌으면 끊긴 것으로 치지 않는다.
    day = today if today in active else today - timedelta(days=1)
    streak = 0
    while day in active:
        streak += 1
        day -= timedelta(days=1)

    return StudyStats(
        question_accuracy=_share(sum(r["grade"] != "again" for r in answers), len(answers)),
        days_to_known=round(sum(spans) / len(spans), 1) if spans else None,
        retention=_share(sum(r["grade"] != "again" for r in cards), len(cards)),
        streak=streak,
        sections_today=sum(d == today for d in read_days),
    )
