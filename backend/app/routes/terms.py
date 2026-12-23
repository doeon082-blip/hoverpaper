"""'알아/헷갈려/몰라' 저장과 조회."""

from fastapi import APIRouter, Depends, Request
from pydantic import BaseModel, Field

from app.deps import get_repo, get_user_id
from app.models import KnowState, TermKind, TermState, VocabEntry
from app.repo.base import Repository
from app.services.study import vocabulary
from app.sync import service

router = APIRouter(prefix="/terms")


class TermStateBody(BaseModel):
    term: str = Field(min_length=1, max_length=200)
    kind: TermKind
    state: KnowState


@router.put("/state")
def put_state(
    body: TermStateBody,
    request: Request,
    user_id: str = Depends(get_user_id),
    repo: Repository = Depends(get_repo),
) -> TermState:
    clock = request.app.state.clock
    return service.set_term_state(repo, clock, user_id, body.term, body.kind, body.state)


@router.get("/states")
def get_states(
    kind: TermKind | None = None,
    user_id: str = Depends(get_user_id),
    repo: Repository = Depends(get_repo),
) -> list[TermState]:
    return repo.list_term_states(user_id, kind)


@router.get("/vocab")
def get_vocab(
    user_id: str = Depends(get_user_id),
    repo: Repository = Depends(get_repo),
) -> list[VocabEntry]:
    return vocabulary(repo, user_id)
