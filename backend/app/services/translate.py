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
_UNIT = r"(?:학기|학년|년|월|일|만|억|원|명|개|시|분|초|쪽|배|%)"
# 단위 뒤가 조사이거나 한글이 아닐 때만 붙인다("3 개월", "1 원자력"은 그대로).
_AFTER = r"(?:$|[^가-힣]|까지|부터|에|은|는|이|가|을|를|의|로|마다|간|쯤|입|나)"
_SPACED_UNIT = re.compile(rf"(?<=\d) (?={_UNIT}{_AFTER})")
# "LoRA 는", "Adam 으로"처럼 영어 낱말 뒤 조사도 띄운다. "이"는 "이 방법"과 헷갈려 뺀다.
_PARTICLE = (
    r"(?:에서는|에서|에게|으로써|으로서|으로|까지|부터|처럼|보다|이라는|라는|입니다|"
    r"은|는|을|를|의|에|로|와|과|도|만|가|인)"
)
# 조사 바로 뒤가 한글이면 낱말의 첫 글자("가중치")이므로 건드리지 않는다.
_SPACED_PARTICLE = re.compile(rf"(?<=[A-Za-z0-9)\]%]) (?={_PARTICLE}(?![가-힣]))")


def tighten(text: str) -> str:
    return _SPACED_PARTICLE.sub("", _SPACED_UNIT.sub("", text))


class Tidy(BaseModel):
    # 요점을 쓴 뒤에 할 일을 고르게 해야 덜 빠뜨린다(필드 순서 = 생성 순서, qwen3.5:9b 실측).
    gist: str
    points: list[str]
    todos: list[str]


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
