"""번역과 쉬운 정리. 설정한 모델(기본은 이 맥의 Ollama)을 쓴다."""

import re
from string import Template
from typing import Any, Literal

from pydantic import BaseModel, ValidationError

from app.llm.base import LLMBadOutput, LLMProvider
from app.llm.prompts import load_prompt

Target = Literal["ko", "en"]
_NAMES: dict[str, str] = {"ko": "한국어", "en": "영어"}
_SCHEMA = {
    "type": "object",
    "properties": {"translation": {"type": "string"}},
    "required": ["translation"],
}
# 모델이 "2027 년", "150 만 원"처럼 띄우는 버릇이 있다.
_UNIT = r"(?:학기|학년|년|월|일|만|억|원|명|개|시|분|초|쪽|%)"
# 단위 뒤가 조사이거나 한글이 아닐 때만 붙인다("3 개월", "1 원자력"은 그대로).
_AFTER = r"(?:$|[^가-힣]|까지|부터|에|은|는|이|가|을|를|의|로|마다|간|쯤|입)"
_SPACED_UNIT = re.compile(rf"(?<=\d) (?={_UNIT}{_AFTER})")


def tighten(text: str) -> str:
    return _SPACED_UNIT.sub("", text)


class Tidy(BaseModel):
    # 할 일을 먼저 쓰게 해야 모델이 빠뜨리지 않는다(필드 순서가 곧 생성 순서).
    todos: list[str]
    gist: str
    points: list[str]


async def _ask(llm: LLMProvider, prompt: str, schema: dict[str, Any]) -> dict[str, Any] | None:
    try:
        return await llm.analyze(prompt, schema)
    except LLMBadOutput:
        return None


async def translate(llm: LLMProvider, text: str, target: Target, previous: str = "") -> str:
    """previous는 앞 조각의 번역. 같은 용어를 같은 말로 옮기게 한다."""
    template, _ = load_prompt("translate")
    context = (
        "바로 앞부분은 이렇게 옮겼다. 같은 용어와 말투를 이어 가라. 이 부분은 다시 옮기지 않는다.\n"
        f"<previous>\n{previous}\n</previous>\n\n"
        if previous
        else ""
    )
    prompt = Template(template).substitute(target=_NAMES[target], context=context, text=text)
    for _ in range(2):  # 빈 답이나 형식이 틀린 답은 한 번 더 묻는다.
        translated = (await _ask(llm, prompt, _SCHEMA) or {}).get("translation")
        if isinstance(translated, str) and translated.strip():
            return tighten(translated.strip()) if target == "ko" else translated.strip()
    raise LLMBadOutput("번역하지 못했어요. 다시 시도해 주세요.")


async def tidy(llm: LLMProvider, text: str) -> Tidy:
    template, _ = load_prompt("tidy")
    prompt = Template(template).substitute(text=text)
    for _ in range(2):
        try:
            answer = Tidy.model_validate(await _ask(llm, prompt, Tidy.model_json_schema()) or {})
        except ValidationError:
            continue
        if answer.gist.strip():
            return Tidy(
                todos=[tighten(t) for t in answer.todos if t.strip()][:8],
                gist=tighten(answer.gist.strip()),
                points=[tighten(p) for p in answer.points if p.strip()][:6],
            )
    raise LLMBadOutput("정리하지 못했어요. 다시 시도해 주세요.")
