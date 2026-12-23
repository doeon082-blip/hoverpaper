"""한국어 ↔ 영어 번역. 설정한 모델(기본은 이 맥의 Ollama)을 쓴다."""

from string import Template
from typing import Literal

from app.llm.base import LLMBadOutput, LLMProvider
from app.llm.prompts import load_prompt

Target = Literal["ko", "en"]
_NAMES: dict[str, str] = {"ko": "한국어", "en": "영어"}
_SCHEMA = {
    "type": "object",
    "properties": {"translation": {"type": "string"}},
    "required": ["translation"],
}


async def translate(llm: LLMProvider, text: str, target: Target) -> str:
    """빈 답이나 형식이 틀린 답은 한 번 더 묻고, 그래도 안 되면 오류."""
    template, _ = load_prompt("translate")
    prompt = Template(template).substitute(target=_NAMES[target], text=text)
    for _ in range(2):
        try:
            answer = await llm.analyze(prompt, _SCHEMA)
        except LLMBadOutput:
            continue
        translated = answer.get("translation")
        if isinstance(translated, str) and translated.strip():
            return translated.strip()
    raise LLMBadOutput("번역하지 못했어요. 다시 시도해 주세요.")
