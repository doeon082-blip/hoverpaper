"""글 번역과 쉬운 정리."""

from fastapi import APIRouter, Depends, Request
from pydantic import BaseModel, Field

from app.deps import get_user_id
from app.services.translate import Target, Tidy, tidy, translate

router = APIRouter()


class TranslateBody(BaseModel):
    text: str = Field(min_length=1, max_length=4000)
    target: Target = "ko"
    previous: str = Field(default="", max_length=600)


class TidyBody(BaseModel):
    text: str = Field(min_length=1, max_length=8000)


@router.post("/translate")
async def translate_text(
    body: TranslateBody, request: Request, user_id: str = Depends(get_user_id)
) -> dict[str, str]:
    llm = request.app.state.analyzer.llm
    return {"translation": await translate(llm, body.text, body.target, body.previous)}


@router.post("/tidy")
async def tidy_text(body: TidyBody, request: Request, user_id: str = Depends(get_user_id)) -> Tidy:
    return await tidy(request.app.state.analyzer.llm, body.text)
