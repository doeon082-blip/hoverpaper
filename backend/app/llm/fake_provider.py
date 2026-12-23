"""테스트·E2E용 가짜 모델. 프롬프트의 <section> 글에서 낱말을 뽑아 정해진 답을 만든다."""

import re
from typing import Any

_SECTION = re.compile(r"<section>\n(.*)\n</section>", re.DOTALL)
_SENTENCE = re.compile(r"[^.!?\n]+[.!?]")
_WORD = re.compile(r"[A-Za-z][A-Za-z-]{5,}")
_STOP = {"section", "because", "through", "between", "however", "therefore", "sentence"}


def _terms(section: str, limit: int) -> list[dict[str, Any]]:
    terms: list[dict[str, Any]] = []
    seen: set[str] = set()
    for sentence in (m.group().strip() for m in _SENTENCE.finditer(section)):
        for word in _WORD.findall(sentence):
            key = word.lower()
            if key in seen or key in _STOP:
                continue
            seen.add(key)
            english = len(terms) % 3 == 2
            terms.append(
                {
                    "term": word,
                    "kind": "english" if english else "term",
                    "short_def": f"{word}의 가짜 정의",
                    "in_paper": "이 섹션에서 쓰인 낱말이에요.",
                    "evidence": sentence,
                    "analogy": None,
                    "pronunciation": "페이크" if english else None,
                    "example": sentence if english else None,
                }
            )
            if len(terms) >= limit:
                return terms
    return terms


class FakeProvider:
    name = "fake"

    def __init__(self, model: str = "fake-1") -> None:
        self.model = model
        self.calls = 0

    async def analyze(self, prompt: str, schema: dict[str, Any]) -> dict[str, Any]:
        self.calls += 1
        match = _SECTION.search(prompt)
        section = match.group(1) if match else prompt
        properties = schema.get("properties", {})
        answer: dict[str, Any] = {}
        if "terms" in properties:
            answer["terms"] = _terms(section, 5)
        if "phrases" in properties:
            answer["phrases"] = [
                {"phrase": "we show that", "meaning": "~임을 보인다", "example": None}
            ]
        if "concepts" in properties:
            answer["concepts"] = [
                {"name": term["term"], "weight": round(1 - i * 0.1, 1)}
                for i, term in enumerate(_terms(section, 5))
            ]
        if "feedback" in properties:
            sentences = [m.group().strip() for m in _SENTENCE.finditer(section)]
            answer["feedback"] = [
                {"kind": kind, "text": f"가짜 피드백 {i + 1}", "evidence": sentence}
                for i, (kind, sentence) in enumerate(
                    zip(("good", "missing"), sentences, strict=False)
                )
            ]
        if "gist" in properties:
            answer.update(todos=[], gist="[가짜 정리]", points=[section[:40]])
        if "translation" in properties:
            answer["translation"] = f"[가짜 번역] {section}"
        if "question" in properties:
            answer["question"] = "이 섹션의 핵심을 한 문장으로 말하면?"
        return answer

    async def ready(self) -> bool:
        return True
