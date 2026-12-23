"""라우트가 쓰는 공통 의존성: 저장소, LLM, 현재 사용자."""

from dataclasses import dataclass

from fastapi import Depends, Request

from app.auth import local
from app.config import Settings
from app.models import AppError
from app.repo.base import Repository

SERVER_DEVICE_ID = "server"


class AuthError(AppError):
    status = 401
    code = "UNAUTHORIZED"


class ForbiddenError(AppError):
    status = 403
    code = "FORBIDDEN"


@dataclass(frozen=True)
class Caller:
    """요청을 보낸 사람. local은 이 컴퓨터에서 직접 온 요청."""

    user_id: str
    device_id: str
    local: bool


def get_settings(request: Request) -> Settings:
    settings: Settings = request.app.state.settings
    return settings


def get_repo(request: Request) -> Repository:
    repo: Repository = request.app.state.repo
    return repo


def is_local_request(request: Request) -> bool:
    """루프백에서, 로컬 이름의 Host로, 프록시를 거치지 않고 온 요청만 '이 컴퓨터'."""
    client = request.client.host if request.client else ""
    return (
        local.is_loopback(client)
        and local.is_local_hostname(request.headers.get("host", ""))
        and "x-forwarded-for" not in request.headers
    )


def _bearer(request: Request) -> str:
    scheme, _, token = request.headers.get("authorization", "").partition(" ")
    return token.strip() if scheme.lower() == "bearer" else ""


def get_caller(request: Request) -> Caller:
    settings: Settings = request.app.state.settings
    repo: Repository = request.app.state.repo
    token = _bearer(request)
    if settings.app_mode == "supabase":
        verifier = request.app.state.verifier
        user_id = verifier.verify(token)
        device = request.headers.get("x-device-id", "web")[:80]
        return Caller(user_id=user_id, device_id=device, local=False)
    if is_local_request(request):
        device = request.headers.get("x-device-id", "mac")[:80]
        return Caller(user_id=local.LOCAL_USER_ID, device_id=device, local=True)
    if not token:
        raise AuthError("기기 연결이 필요해요.")
    row = repo.find_device(local.hash_token(token))
    if row is None or row.get("revoked_at") is not None:
        raise AuthError("연결이 끊긴 기기예요. 다시 연결해 주세요.")
    repo.touch_device(row["id"])
    return Caller(user_id=str(row["user_id"]), device_id=str(row["id"]), local=False)


def get_user_id(caller: Caller = Depends(get_caller)) -> str:
    return caller.user_id


def require_local(request: Request) -> None:
    """기기 등록·해제처럼 이 컴퓨터 앞에서만 해야 하는 일."""
    if not is_local_request(request):
        raise ForbiddenError("이 기능은 맥에서만 쓸 수 있어요.")
