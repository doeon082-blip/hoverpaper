"""오프라인에서 쌓인 변경 받기(push)와 새 변경 주기(pull)."""

from fastapi import APIRouter, Depends, Query

from app.deps import get_repo, get_user_id
from app.models import SyncPullResponse, SyncPushRequest, SyncPushResponse
from app.repo.base import Repository
from app.sync import service

router = APIRouter(prefix="/sync")


@router.post("/push")
def push(
    body: SyncPushRequest,
    user_id: str = Depends(get_user_id),
    repo: Repository = Depends(get_repo),
) -> SyncPushResponse:
    return service.push(repo, user_id, body.changes)


@router.get("/pull")
def pull(
    since: int = Query(default=0, ge=0),
    limit: int = Query(default=service.PULL_LIMIT, ge=1, le=service.PULL_LIMIT),
    user_id: str = Depends(get_user_id),
    repo: Repository = Depends(get_repo),
) -> SyncPullResponse:
    return service.pull(repo, user_id, since, limit)
