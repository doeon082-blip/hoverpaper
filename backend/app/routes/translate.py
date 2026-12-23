"""글 번역과 쉬운 정리."""

from fastapi import APIRouter, Depends, Request
from pydantic import BaseModel, Field

from app.deps import get_user_id
from app.llm.base import LLMProvider
from app.services.translate import Target, Tidy, tidy, translate
from app.services.usage import count_call

router = APIRouter()


class TranslateBody(BaseModel):
    text: str = Field(min_length=1, max_length=4000)
    target: Target = "ko"
    previous: str = Field(default="", max_length=600)


class TidyBody(BaseModel):
    text: str = Field(min_length=1, max_length=8000)


def _model(request: Request, user_id: str) -> LLMProvider:
    # 긴 글은 조각마다 한 번씩 불러 수가 많다. 돈이 드는 클라우드 모델일 때만 하루 상한에 넣는다.
    state = request.app.state
    llm: LLMProvider = state.llm
    if llm.name == "gemini":
        count_call(state.repo, user_id, state.settings.daily_llm_limit)
    return llm


@router.post("/translate")
async def translate_text(
    body: TranslateBody, request: Request, user_id: str = Depends(get_user_id)
) -> dict[str, str]:
    llm = _model(request, user_id)
    return {"translation": await translate(llm, body.text, body.target, body.previous)}


@router.post("/tidy")
async def tidy_text(body: TidyBody, request: Request, user_id: str = Depends(get_user_id)) -> Tidy:
    return await tidy(_model(request, user_id), body.text)
