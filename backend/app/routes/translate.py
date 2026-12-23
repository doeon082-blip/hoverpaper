"""글 번역."""

from fastapi import APIRouter, Depends, Request
from pydantic import BaseModel, Field

from app.deps import get_user_id
from app.services.translate import Target, translate

router = APIRouter()


class TranslateBody(BaseModel):
    text: str = Field(min_length=1, max_length=4000)
    target: Target = "ko"


@router.post("/translate")
async def translate_text(
    body: TranslateBody, request: Request, user_id: str = Depends(get_user_id)
) -> dict[str, str]:
    llm = request.app.state.analyzer.llm
    return {"translation": await translate(llm, body.text, body.target)}
