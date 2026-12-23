"""서버 상태. 다른 기기가 주소를 확인할 때도 쓰므로 로그인 없이 열려 있다."""

from typing import Any

from fastapi import APIRouter, Request

router = APIRouter()


@router.get("/health")
async def health(request: Request) -> dict[str, Any]:
    settings = request.app.state.settings
    llm = request.app.state.llm
    return {
        "status": "ok",
        "mode": settings.app_mode,
        "llm_provider": settings.llm_provider,
        "model": llm.model,
        "llm_ready": await llm.ready(),
    }
