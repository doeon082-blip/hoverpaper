"""복습·퀴즈·요약 숫자·학술 표현, 읽기 준비도, 내 기록 검색, 참고문헌."""

from fastapi import APIRouter, Depends, Query, Request
from pydantic import BaseModel, Field

from app.deps import get_repo, get_user_id
from app.models import (
    ExplainResult,
    Grade,
    PhraseEntry,
    QuizItem,
    Readiness,
    ReferenceOut,
    ReviewKind,
    SearchHit,
    StudyCard,
    StudyStats,
)
from app.repo.base import Repository
from app.services import study
from app.services.explain import ExplainService
from app.services.readiness import ReadinessService
from app.services.references import ReferenceService
from app.services.search import search

router = APIRouter()


class ReviewBody(BaseModel):
    term: str = Field(min_length=1, max_length=300)
    kind: ReviewKind
    grade: Grade
    answer: str | None = Field(default=None, max_length=5000)


@router.get("/study/due")
def due(
    limit: int = Query(default=20, ge=1, le=100),
    user_id: str = Depends(get_user_id),
    repo: Repository = Depends(get_repo),
) -> list[StudyCard]:
    return study.due_cards(repo, user_id, limit)


@router.post("/study/review")
def review(
    body: ReviewBody,
    request: Request,
    user_id: str = Depends(get_user_id),
    repo: Repository = Depends(get_repo),
) -> dict[str, str]:
    clock = request.app.state.clock
    due_at = study.review(repo, clock, user_id, body.term, body.kind, body.grade, body.answer)
    return {"next_review_at": due_at}


@router.get("/study/quiz")
def quiz(
    limit: int = Query(default=10, ge=1, le=50),
    user_id: str = Depends(get_user_id),
    repo: Repository = Depends(get_repo),
) -> list[QuizItem]:
    return study.quiz(repo, user_id, limit)


@router.get("/study/stats")
def stats(user_id: str = Depends(get_user_id), repo: Repository = Depends(get_repo)) -> StudyStats:
    return study.stats(repo, user_id)


@router.get("/study/phrases")
def phrases(
    user_id: str = Depends(get_user_id), repo: Repository = Depends(get_repo)
) -> list[PhraseEntry]:
    return study.phrase_entries(repo, user_id)


@router.get("/papers/{paper_id}/readiness")
async def readiness(
    paper_id: str, request: Request, user_id: str = Depends(get_user_id)
) -> Readiness:
    service: ReadinessService = request.app.state.readiness
    return await service.readiness(user_id, paper_id)


@router.get("/papers/{paper_id}/references/{n}")
async def reference(
    paper_id: str,
    n: int,
    request: Request,
    summary: bool = False,
    user_id: str = Depends(get_user_id),
) -> ReferenceOut:
    service: ReferenceService = request.app.state.references
    return await service.get(user_id, paper_id, n, summary=summary)


class ExplainBody(BaseModel):
    answer: str = Field(min_length=10, max_length=4000)


@router.post("/papers/{paper_id}/sections/{idx}/explain")
async def explain(
    paper_id: str,
    idx: int,
    body: ExplainBody,
    request: Request,
    user_id: str = Depends(get_user_id),
) -> ExplainResult:
    service: ExplainService = request.app.state.explain
    return await service.feedback(user_id, paper_id, idx, body.answer)


@router.get("/search")
def find(
    q: str = Query(min_length=1, max_length=100),
    user_id: str = Depends(get_user_id),
    repo: Repository = Depends(get_repo),
) -> list[SearchHit]:
    return search(repo, user_id, q)
