"""읽기 준비도: 논문의 핵심 개념을 한 번 뽑아 두고(LLM 1번) 내 '알아' 목록과 비교한다."""

from collections.abc import Mapping
from string import Template
from typing import Any

from pydantic import BaseModel, ValidationError

from app.llm.base import LLMBadOutput, LLMError, LLMProvider
from app.llm.prompts import load_prompt
from app.models import AppError, LlmCall, NotFoundError, Paper, Readiness
from app.repo.base import Repository
from app.services.papers import BodyLoader, stored_body
from app.services.usage import count_call

PROMPT_NAME = "paper_concepts"
MAX_CONCEPTS = 8
FIRST_COUNT = 3
MAX_INPUT_CHARS = 6000


class NotPaperError(AppError):
    status = 422
    code = "NOT_PAPER"


class _Concept(BaseModel):
    name: str
    weight: float = 0.5


class _Concepts(BaseModel):
    concepts: list[_Concept]


def _schema() -> dict[str, Any]:
    concept = {
        "type": "object",
        "properties": {"name": {"type": "string"}, "weight": {"type": "number"}},
        "required": ["name", "weight"],
    }
    return {
        "type": "object",
        "properties": {"concepts": {"type": "array", "maxItems": MAX_CONCEPTS, "items": concept}},
        "required": ["concepts"],
    }


def score(concepts: list[tuple[str, float]], states: Mapping[str, str]) -> Readiness:
    """중요도로 따진 '아는 비율'과 먼저 볼 개념(몰라·처음 보는 것부터 중요한 순)."""
    total = sum(weight for _, weight in concepts)
    known = sum(weight for name, weight in concepts if states.get(name) == "known")
    missing = sorted(
        (c for c in concepts if states.get(c[0]) != "known"),
        key=lambda c: (states.get(c[0]) == "fuzzy", -c[1], c[0]),
    )
    return Readiness(
        percent=round(known / total * 100) if total else 0,
        first_concepts=[name for name, _ in missing[:FIRST_COUNT]],
    )


class ReadinessService:
    def __init__(
        self,
        repo: Repository,
        llm: LLMProvider,
        daily_limit: int,
        load_body: BodyLoader = stored_body,
    ) -> None:
        self.load_body = load_body
        self.repo = repo
        self.llm = llm
        self.daily_limit = daily_limit

    async def _extract(self, user_id: str, paper: Paper) -> list[tuple[str, float]]:
        template, version = load_prompt(PROMPT_NAME)
        opening = "\n\n".join(s.markdown for s in paper.sections or [])[:MAX_INPUT_CHARS]
        prompt = Template(template).substitute(
            title=paper.title, headings=", ".join(paper.section_headings), section=opening
        )
        count_call(self.repo, user_id, self.daily_limit)
        call = LlmCall(
            user_id=user_id,
            provider=self.llm.name,
            model=self.llm.model,
            prompt_version=version,
            input_chars=len(prompt),
            json_ok=False,
        )
        try:
            answer = _Concepts.model_validate(await self.llm.analyze(prompt, _schema()))
        except (LLMBadOutput, ValidationError) as error:
            call.error = type(error).__name__
            self.repo.log_llm_call(call)
            raise LLMBadOutput(
                "모델이 형식에 맞는 답을 주지 않았어요. 다시 시도해 주세요."
            ) from error
        except LLMError as error:
            call.error = error.code
            self.repo.log_llm_call(call)
            raise
        call.json_ok = True
        self.repo.log_llm_call(call)
        found: dict[str, float] = {}
        for concept in answer.concepts[:MAX_CONCEPTS]:
            name = self.repo.canonical_term(" ".join(concept.name.split()).lower())
            if name:
                found.setdefault(name, min(max(concept.weight, 0.05), 1.0))
        return list(found.items())

    async def readiness(self, user_id: str, paper_id: str) -> Readiness:
        paper = self.repo.get_paper(user_id, paper_id)
        if paper is None:
            raise NotFoundError("논문을 찾을 수 없어요.")
        # 올린 문서에 참고문헌이 없으면 논문이 아닌 일반 문서로 본다.
        if paper.source_kind != "arxiv" and not paper.reference_items:
            raise NotPaperError("읽기 준비도는 논문에서만 볼 수 있어요.")
        concepts = self.repo.get_concepts(paper_id)
        if not concepts:
            concepts = await self._extract(user_id, await self.load_body(paper))
            self.repo.set_concepts(paper_id, concepts)
        states = {s.term: s.state for s in self.repo.list_term_states(user_id)}
        return score(concepts, states)
