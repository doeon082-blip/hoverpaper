"""논문 넣기·목록·본문·원본 PDF·목록에서 빼기."""

from fastapi import APIRouter, Depends, Request, UploadFile
from fastapi.responses import FileResponse
from pydantic import BaseModel, Field

from app.deps import get_user_id
from app.models import ImportResult, PaperOut, PaperSummary
from app.services.import_marks import import_marks
from app.services.papers import MAX_UPLOAD_BYTES, PaperService

router = APIRouter(prefix="/papers")


class UrlBody(BaseModel):
    url: str = Field(min_length=1, max_length=500)


def get_papers(request: Request) -> PaperService:
    service: PaperService = request.app.state.papers
    return service


@router.post("")
async def add_paper(
    body: UrlBody,
    user_id: str = Depends(get_user_id),
    papers: PaperService = Depends(get_papers),
) -> PaperOut:
    return papers.to_out(await papers.add_from_arxiv(user_id, body.url))


@router.post("/upload")
async def upload_paper(
    file: UploadFile,
    user_id: str = Depends(get_user_id),
    papers: PaperService = Depends(get_papers),
) -> PaperOut:
    data = await file.read(MAX_UPLOAD_BYTES + 1)  # 상한을 넘는지만 알면 된다.
    return papers.to_out(await papers.add_upload(user_id, file.filename or "", data))


@router.post("/{paper_id}/import-annotations")
def import_annotations(
    paper_id: str,
    file: UploadFile,
    request: Request,
    user_id: str = Depends(get_user_id),
    papers: PaperService = Depends(get_papers),
) -> ImportResult:
    stored = papers.pdf_path(papers.get(user_id, paper_id).paper_key)
    data = file.file.read(MAX_UPLOAD_BYTES + 1)
    state = request.app.state
    return import_marks(state.repo, state.clock, user_id, paper_id, data, stored)


@router.get("")
def list_papers(
    user_id: str = Depends(get_user_id), papers: PaperService = Depends(get_papers)
) -> list[PaperSummary]:
    return papers.repo.list_papers(user_id)


@router.get("/{paper_id}")
async def get_paper(
    paper_id: str,
    user_id: str = Depends(get_user_id),
    papers: PaperService = Depends(get_papers),
) -> PaperOut:
    paper = papers.get(user_id, paper_id)
    papers.repo.touch_paper(user_id, paper_id)
    # 클라우드에 저장하지 않은 본문은 여기서 arXiv에서 다시 받는다.
    return papers.to_out(await papers.with_body(paper))


@router.delete("/{paper_id}", status_code=204)
def remove_paper(
    paper_id: str,
    user_id: str = Depends(get_user_id),
    papers: PaperService = Depends(get_papers),
) -> None:
    papers.remove(user_id, paper_id)


@router.get("/{paper_id}/file")
def get_file(
    paper_id: str,
    user_id: str = Depends(get_user_id),
    papers: PaperService = Depends(get_papers),
) -> FileResponse:
    return FileResponse(papers.file_for(user_id, paper_id), media_type="application/pdf")
