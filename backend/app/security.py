"""모든 요청에 먼저 적용하는 네트워크 규칙(토큰 확인 전 단계)."""

from urllib.parse import urlsplit

from fastapi import Request
from fastapi.responses import JSONResponse
from starlette.middleware.base import BaseHTTPMiddleware, RequestResponseEndpoint
from starlette.responses import Response

from app.auth import local
from app.deps import is_local_request

_SAFE_METHODS = {"GET", "HEAD", "OPTIONS"}


def _deny(code: str, message: str) -> JSONResponse:
    return JSONResponse({"detail": {"code": code, "message": message}}, status_code=403)


class NetworkGuard(BaseHTTPMiddleware):
    """사설망 밖·연결 꺼짐·다른 사이트의 쓰기 요청을 거른다."""

    async def dispatch(self, request: Request, call_next: RequestResponseEndpoint) -> Response:
        settings = request.app.state.settings
        client = request.client.host if request.client else ""
        if settings.app_mode == "local" and not is_local_request(request):
            if not local.is_private(client):
                return _deny("NOT_PRIVATE", "집 안 네트워크나 Tailscale에서만 접속할 수 있어요.")
            if not local.remote_access_enabled(request.app.state.repo):
                return _deny("REMOTE_OFF", "맥에서 '다른 기기 연결'을 켜 주세요.")
        # 다른 웹사이트가 내 브라우저를 시켜 쓰기 요청을 보내는 것(CSRF)을 막는다.
        origin = request.headers.get("origin")
        if request.method not in _SAFE_METHODS and origin:
            same_origin = urlsplit(origin).netloc == request.headers.get("host")
            if not same_origin and origin not in settings.cors_origin_list:
                return _deny("BAD_ORIGIN", "허용되지 않은 곳에서 온 요청이에요.")
        return await call_next(request)
