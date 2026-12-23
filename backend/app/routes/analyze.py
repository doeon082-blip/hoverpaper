"""섹션 분석과 '설명 틀렸어' 신고."""

from fastapi import APIRouter, Depends, Request
from pydantic import BaseModel, Field

from app.deps import get_user_id
from app.models import Level, NotFoundError, SectionAnalysis
from app.services.analyze import Analyzer

router = APIRouter()


class AnalyzeBody(BaseModel):
    force: bool = False
    level: Level = "normal"


class ReportBody(BaseModel):
    paper_id: str
    idx: int = Field(ge=0)
    term: str = Field(min_length=1, max_length=200)
    level: Level = "normal"
    reason: str | None = Field(default=None, max_length=500)


def get_analyzer(request: Request) -> Analyzer:
    analyzer: Analyzer = request.app.state.analyzer
    return analyzer


@router.post("/papers/{paper_id}/sections/{idx}/analyze")
async def analyze(
    paper_id: str,
    idx: int,
    body: AnalyzeBody | None = None,
    user_id: str = Depends(get_user_id),
    analyzer: Analyzer = Depends(get_analyzer),
) -> SectionAnalysis:
    options = body or AnalyzeBody()
    return await analyzer.analyze_section(
        user_id, paper_id, idx, force=options.force, level=options.level
    )


@router.get("/papers/{paper_id}/sections/{idx}/analysis")
def cached_analysis(
    paper_id: str,
    idx: int,
    level: Level = "normal",
    user_id: str = Depends(get_user_id),
    analyzer: Analyzer = Depends(get_analyzer),
) -> SectionAnalysis:
    result = analyzer.cached_section(user_id, paper_id, idx, level)
    if result is None:
        raise NotFoundError("아직 분석하지 않은 섹션이에요.")
    return result


@router.post("/reports")
def report(
    body: ReportBody,
    user_id: str = Depends(get_user_id),
    analyzer: Analyzer = Depends(get_analyzer),
) -> dict[str, bool]:
    analyzer.report(user_id, body.paper_id, body.idx, body.level, body.term, body.reason)
    return {"ok": True}
