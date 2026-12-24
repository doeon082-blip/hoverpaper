"""설명 연습: 내 말로 쓴 설명을 원문과 비교한다. 피드백마다 근거 문장을 본문에서 확인한다."""

from string import Template
from typing import Any, Literal

from pydantic import BaseModel, ValidationError

from app.llm.base import LLMBadOutput, LLMError, LLMProvider
from app.llm.prompts import load_prompt
from app.models import ExplainFeedback, ExplainResult, LlmCall, NotFoundError
from app.repo.base import Repository
from app.services.analyze import MAX_CHUNK_CHARS
from app.services.evidence import evidence_ok
from app.services.papers import BodyLoader, stored_body
from app.services.usage import count_call

PROMPT_NAME = "explain_feedback"
MAX_FEEDBACK = 5


class _Item(BaseModel):
    kind: Literal["good", "missing", "wrong"]
    text: str
    evidence: str = ""


class _Answer(BaseModel):
    feedback: list[_Item]


def _schema() -> dict[str, Any]:
    item = {
        "type": "object",
        "properties": {
            "kind": {"type": "string", "enum": ["good", "missing", "wrong"]},
            "text": {"type": "string"},
            "evidence": {"type": "string"},
        },
        "required": ["kind", "text", "evidence"],
    }
    return {
        "type": "object",
        "properties": {"feedback": {"type": "array", "maxItems": MAX_FEEDBACK, "items": item}},
        "required": ["feedback"],
    }


class ExplainService:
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

    async def _ask(self, user_id: str, version: str, prompt: str) -> _Answer:
        """모델 호출 1번 + JSON이 깨지면 1번 더. 시도마다 기록한다."""
        for _ in range(2):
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
                answer = _Answer.model_validate(await self.llm.analyze(prompt, _schema()))
            except (LLMBadOutput, ValidationError) as error:
                call.error = type(error).__name__
                self.repo.log_llm_call(call)
                continue
            except LLMError as error:
                call.error = error.code
                self.repo.log_llm_call(call)
                raise
            call.json_ok = True
            self.repo.log_llm_call(call)
            return answer
        raise LLMBadOutput("모델이 형식에 맞는 답을 주지 않았어요. 다시 시도해 주세요.")

    async def feedback(self, user_id: str, paper_id: str, idx: int, answer: str) -> ExplainResult:
        paper = self.repo.get_paper(user_id, paper_id)
        if paper is None:
            raise NotFoundError("논문을 찾을 수 없어요.")
        sections = (await self.load_body(paper)).sections or []
        if not 0 <= idx < len(sections):
            raise NotFoundError("섹션을 찾을 수 없어요.")
        section = sections[idx]
        template, version = load_prompt(PROMPT_NAME)
        prompt = Template(template).substitute(
            title=paper.title,
            heading=section.heading,
            section=section.markdown[:MAX_CHUNK_CHARS],
            answer=answer,
        )
        reply = await self._ask(user_id, version, prompt)
        items = [
            ExplainFeedback(
                **item.model_dump(), evidence_ok=evidence_ok(item.evidence, section.markdown)
            )
            for item in reply.feedback[:MAX_FEEDBACK]
            if item.text.strip()
        ]
        result = ExplainResult(
            feedback=items,
            evidence=list(dict.fromkeys(i.evidence for i in items if i.evidence_ok)),
        )
        self.repo.add_explain_attempt(user_id, paper_id, idx, answer, result.model_dump_json())
        return result
