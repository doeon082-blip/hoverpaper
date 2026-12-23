"""설치 파일과 새 버전 안내. 설치 파일은 비밀이 아니라서 토큰 없이 받는다.

브라우저·업데이터는 토큰을 붙일 수 없다.
사설망·'다른 기기 연결' 규칙(NetworkGuard)은 그대로 적용된다.
"""

from fastapi import APIRouter, Request, Response
from fastapi.responses import FileResponse, JSONResponse

from app.models import NotFoundError
from app.services import updates

router = APIRouter(prefix="/updates")


def _base_url(request: Request) -> str:
    return str(request.base_url).rstrip("/")


@router.get("/latest.json")
def latest(request: Request) -> Response:
    manifest = updates.desktop_manifest(request.app.state.settings.updates_path, _base_url(request))
    # 204는 Tauri updater에게 "새 버전 없음"이다.
    return JSONResponse(manifest) if manifest else Response(status_code=204)


@router.get("/android.json")
def android(request: Request) -> Response:
    manifest = updates.android_manifest(request.app.state.settings.updates_path, _base_url(request))
    return JSONResponse(manifest) if manifest else Response(status_code=204)


@router.get("/files/{path:path}")
def files(path: str, request: Request) -> FileResponse:
    found = updates.update_file(request.app.state.settings.updates_path, path)
    if found is None:
        raise NotFoundError("그 설치 파일이 없어요.")
    return FileResponse(found, filename=found.name)
