"""내 기록 내보내기와 가져오기."""

from typing import Any, Literal

from fastapi import APIRouter, Body, Depends
from fastapi.responses import JSONResponse, PlainTextResponse, Response

from app.config import Settings
from app.deps import get_repo, get_settings, get_user_id
from app.models import NotFoundError
from app.repo.base import Repository
from app.services import export

router = APIRouter()

_TYPES = {
    "md": ("text/markdown", "md"),
    "csv": ("text/csv", "csv"),
    "anki": ("text/tab-separated-values", "txt"),
}


def _attachment(name: str) -> dict[str, str]:
    return {"Content-Disposition": f'attachment; filename="{name}"'}


@router.get("/export")
def export_all(
    format: Literal["md", "csv", "anki", "json"] = "json",
    user_id: str = Depends(get_user_id),
    repo: Repository = Depends(get_repo),
) -> Response:
    if format == "json":
        data = export.export_json(repo, user_id)
        return JSONResponse(data, headers=_attachment("hoverpaper.json"))
    media_type, suffix = _TYPES[format]
    return PlainTextResponse(
        export.export_text(repo, user_id, format),
        media_type=media_type,
        headers=_attachment(f"hoverpaper.{suffix}"),
    )


@router.post("/import")
def import_all(
    data: dict[str, Any] = Body(),
    user_id: str = Depends(get_user_id),
    repo: Repository = Depends(get_repo),
    settings: Settings = Depends(get_settings),
) -> dict[str, int]:
    return export.import_json(repo, user_id, data, app_mode=settings.app_mode)


@router.get("/papers/{paper_id}/export")
def export_paper(
    paper_id: str,
    user_id: str = Depends(get_user_id),
    repo: Repository = Depends(get_repo),
) -> PlainTextResponse:
    paper = repo.get_paper(user_id, paper_id)
    if paper is None:
        raise NotFoundError("논문을 찾을 수 없어요.")
    return PlainTextResponse(
        export.paper_markdown(repo, user_id, paper), media_type="text/markdown"
    )
