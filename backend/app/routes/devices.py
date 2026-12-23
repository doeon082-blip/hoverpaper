"""다른 기기 연결: 등록 코드, 기기 목록, 연결 끊기, 켜고 끄기."""

from typing import Any

from fastapi import APIRouter, Depends, Request
from pydantic import BaseModel, Field

from app.auth import local
from app.deps import get_repo, require_local
from app.models import Device, NotFoundError
from app.repo.base import Repository

router = APIRouter()


class PairRequest(BaseModel):
    code: str = Field(pattern=r"^\d{6}$")
    name: str = Field(default="", max_length=60)


class RemoteAccess(BaseModel):
    enabled: bool


@router.post("/pair")
def pair(body: PairRequest, repo: Repository = Depends(get_repo)) -> dict[str, str]:
    """새 기기가 코드를 보내고 자기 전용 토큰을 받는다(토큰은 이때 한 번만 보인다)."""
    token, device_id = local.pair_device(repo, body.code, body.name)
    return {"token": token, "device_id": device_id}


@router.post("/devices/pairing-code", dependencies=[Depends(require_local)])
def pairing_code(request: Request, repo: Repository = Depends(get_repo)) -> dict[str, Any]:
    code, expires_at = local.create_pairing_code(repo)
    port = request.url.port or 8000
    urls = [f"http://{ip}:{port}" for ip in local.lan_addresses()]
    return {"code": code, "expires_at": expires_at, "urls": urls}


@router.get("/devices", dependencies=[Depends(require_local)])
def devices(repo: Repository = Depends(get_repo)) -> list[Device]:
    return repo.list_devices(local.LOCAL_USER_ID)


@router.delete("/devices/{device_id}", dependencies=[Depends(require_local)])
def revoke(device_id: str, repo: Repository = Depends(get_repo)) -> dict[str, bool]:
    if not repo.revoke_device(local.LOCAL_USER_ID, device_id):
        raise NotFoundError("기기를 찾을 수 없어요.")
    return {"ok": True}


@router.get("/remote-access", dependencies=[Depends(require_local)])
def get_remote_access(repo: Repository = Depends(get_repo)) -> RemoteAccess:
    return RemoteAccess(enabled=local.remote_access_enabled(repo))


@router.put("/remote-access", dependencies=[Depends(require_local)])
def put_remote_access(
    body: RemoteAccess, request: Request, repo: Repository = Depends(get_repo)
) -> RemoteAccess:
    local.set_remote_access(repo, body.enabled)
    # app.serve로 켠 서버면 듣는 주소(127.0.0.1 ↔ 전체)를 바꾸려고 다시 시작한다.
    restart = getattr(request.app.state, "restart_server", None)
    if restart is not None:
        restart()
    return body
