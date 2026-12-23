"""LLM 제공자의 공통 모양과 오류."""

import json
from typing import Any, Protocol

from app.models import AppError

TEMPERATURE = 0.2
TIMEOUT_SECONDS = 120.0


class LLMError(AppError):
    """모델 서버에 닿지 못하거나 답을 받지 못함."""

    status = 503
    code = "LLM_UNAVAILABLE"


class LLMBadOutput(LLMError):
    """답은 왔는데 약속한 JSON이 아님. 서비스가 한 번 더 요청한다."""

    code = "LLM_BAD_OUTPUT"


class LLMProvider(Protocol):
    name: str
    model: str

    async def analyze(self, prompt: str, schema: dict[str, Any]) -> dict[str, Any]: ...

    async def ready(self) -> bool: ...


def parse_json_object(text: str) -> dict[str, Any]:
    """모델이 코드 블록으로 감싸 보내도 객체 하나를 꺼낸다."""
    cleaned = text.strip().removeprefix("```json").removeprefix("```").removesuffix("```").strip()
    try:
        value = json.loads(cleaned)
    except json.JSONDecodeError as error:
        raise LLMBadOutput("모델 답이 JSON이 아니에요.") from error
    if not isinstance(value, dict):
        raise LLMBadOutput("모델 답이 JSON 객체가 아니에요.")
    return value
