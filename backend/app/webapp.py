"""빌드된 화면을 서버가 직접 준다(아이패드 브라우저용). 화면과 API가 같은 주소라 설정이 없다."""

import re
from pathlib import Path

from fastapi import Request
from fastapi.responses import FileResponse
from starlette.middleware.base import BaseHTTPMiddleware, RequestResponseEndpoint
from starlette.responses import Response
from starlette.types import ASGIApp

# 화면 주소(React Router). /papers/{id}는 API와 같은 모양이라 '문서를 달라'는 요청만 화면으로 본다.
_PAGES = re.compile(r"^/(?:vocab|review|play|scan|report|login|papers/[^/]+)?$")
_TYPES = {".webmanifest": "application/manifest+json"}


class WebApp(BaseHTTPMiddleware):
    def __init__(self, app: ASGIApp, folder: Path) -> None:
        super().__init__(app)
        self.folder = folder.resolve()

    def _file(self, path: str) -> Path | None:
        """요청 경로의 빌드 파일. 폴더 밖을 가리키면 없는 것으로."""
        try:
            found = (self.folder / path.lstrip("/")).resolve()
            return found if found.is_relative_to(self.folder) and found.is_file() else None
        except OSError, ValueError:  # 너무 긴 이름, 널 문자
            return None

    async def dispatch(self, request: Request, call_next: RequestResponseEndpoint) -> Response:
        if request.method in ("GET", "HEAD"):
            path = request.url.path
            found = self._file(path) if path != "/" else None
            if found is not None:
                return FileResponse(found, media_type=_TYPES.get(found.suffix))
            wants_page = "text/html" in request.headers.get("accept", "")
            index = self.folder / "index.html"
            if (path == "/" or wants_page) and _PAGES.match(path) and index.is_file():
                # 새로 빌드하면 바로 반영되게 문서는 저장해 두지 않는다.
                return FileResponse(index, headers={"Cache-Control": "no-cache"})
        return await call_next(request)
