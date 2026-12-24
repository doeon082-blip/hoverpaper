"""섹션 분석: 캐시 확인 → 프롬프트 → LLM → 검증 → 근거 확인 → 저장."""

import asyncio
import hashlib
import json
import logging
import re
import time
from collections import defaultdict
from pathlib import Path
from string import Template
from typing import Any

from pydantic import BaseModel, ValidationError

from app.llm.base import LLMBadOutput, LLMError, LLMProvider
from app.llm.prompts import load_prompt
from app.models import (
    AnalysisRecord,
    Level,
    LlmCall,
    NotFoundError,
    Paper,
    PhraseOut,
    RecallNote,
    Section,
    SectionAnalysis,
    TermKind,
    TermOut,
)
from app.repo.base import Repository, now_iso
from app.services.evidence import evidence_ok
from app.services.papers import BodyLoader, stored_body
from app.services.study import collect_phrases
from app.services.usage import count_call
from app.sync.clock import Clock

logger = logging.getLogger(__name__)

PROMPT_NAME = "analyze_section"
MAX_CHUNK_CHARS = 12_000
MAX_CHUNKS = 8
MAX_TERMS = 12
MAX_PHRASES = 5

LEVEL_GUIDES: dict[str, str] = {
    "easy": "중학생도 알 수 있게 쉬운 말로. 다른 전문 용어를 쓰지 말고 비유를 꼭 넣어.",
    "normal": "대학생 눈높이로. 필요한 전문 용어는 쓰되 짧게 풀어 줘.",
    "deep": "그 분야 대학원생 눈높이로. 수학적 의미와 관련 개념까지 정확하게.",
}


class _Term(BaseModel):
    term: str
    kind: TermKind
    short_def: str
    in_paper: str = ""
    evidence: str = ""
    analogy: str | None = None
    pronunciation: str | None = None
    example: str | None = None


class _Answer(BaseModel):
    """모델에게 요구하는 답 모양."""

    terms: list[_Term]
    phrases: list[PhraseOut] = []
    question: str | None = None


def _schema() -> dict[str, Any]:
    text = {"type": "string"}
    optional = {"type": ["string", "null"]}
    term = {
        "type": "object",
        "properties": {
            "term": text,
            "kind": {"type": "string", "enum": ["term", "english"]},
            "short_def": text,
            "in_paper": text,
            "evidence": text,
            "analogy": optional,
            "pronunciation": optional,
            "example": optional,
        },
        "required": ["term", "kind", "short_def", "in_paper", "evidence"],
    }
    phrase = {
        "type": "object",
        "properties": {"phrase": text, "meaning": text, "example": optional},
        "required": ["phrase", "meaning"],
    }
    return {
        "type": "object",
        "properties": {
            "terms": {"type": "array", "maxItems": MAX_TERMS, "items": term},
            "phrases": {"type": "array", "maxItems": MAX_PHRASES, "items": phrase},
            "question": optional,
        },
        "required": ["terms", "phrases", "question"],
    }


def cache_key(
    paper_key: str, idx: int, model: str, prompt_version: str, level: str = "normal"
) -> str:
    raw = json.dumps([paper_key, idx, model, prompt_version, level])
    return hashlib.sha256(raw.encode()).hexdigest()


def split_chunks(text: str, limit: int = MAX_CHUNK_CHARS) -> list[str]:
    """긴 섹션은 문단 경계에서 나눈다. 문단 하나가 더 길면 글자 수로 자른다."""
    chunks: list[str] = []
    current = ""
    for paragraph in text.split("\n\n"):
        while len(paragraph) > limit:
            cut = paragraph.rfind(". ", 0, limit) + 1 or limit
            if current:
                chunks.append(current)
                current = ""
            chunks.append(paragraph[:cut])
            paragraph = paragraph[cut:].lstrip()
        candidate = f"{current}\n\n{paragraph}" if current else paragraph
        if len(candidate) > limit:
            chunks.append(current)
            current = paragraph
        else:
            current = candidate
    if current.strip():
        chunks.append(current)
    return chunks


_PARENTHESIS = re.compile(r"^(.{3,}?)\s*\(([^()]{2,20})\)$")


class Analyzer:
    def __init__(
        self,
        repo: Repository,
        llm: LLMProvider,
        daily_limit: int,
        report_log: Path,
        clock: Clock,
        load_body: BodyLoader = stored_body,
    ) -> None:
        self.load_body = load_body
        self.repo = repo
        self.llm = llm
        self.daily_limit = daily_limit
        self.report_log = report_log
        self.clock = clock
        # 같은 섹션을 동시에 두 번 요청해도(미리 분석) 모델은 한 번만 부른다.
        self._locks: defaultdict[str, asyncio.Lock] = defaultdict(asyncio.Lock)

    def _paper(self, user_id: str, paper_id: str, idx: int) -> Paper:
        """그 섹션이 있는 내 논문. 저장하지 않은 본문이면 sections는 아직 비어 있다."""
        paper = self.repo.get_paper(user_id, paper_id)
        if paper is None:
            raise NotFoundError("논문을 찾을 수 없어요.")
        if not 0 <= idx < paper.section_count:
            raise NotFoundError("섹션을 찾을 수 없어요.")
        return paper

    async def _ask(
        self, user_id: str, key: str, version: str, prompt: str, section_text: str
    ) -> _Answer:
        """모델 호출 1번 + JSON이 깨지면 1번 더. 시도마다 기록한다."""
        schema = _schema()
        for attempt in (1, 2):
            count_call(self.repo, user_id, self.daily_limit)
            started = time.perf_counter()
            call = LlmCall(
                user_id=user_id,
                cache_key=key,
                provider=self.llm.name,
                model=self.llm.model,
                prompt_version=version,
                input_chars=len(prompt),
                json_ok=False,
            )
            try:
                raw = await self.llm.analyze(prompt, schema)
                answer = _Answer.model_validate(raw)
            except (LLMBadOutput, ValidationError) as error:
                call.latency_ms = int((time.perf_counter() - started) * 1000)
                call.error = type(error).__name__
                self.repo.log_llm_call(call)
                logger.warning("모델 답 형식 오류 (%d번째)", attempt)
                continue
            except LLMError as error:
                call.error = error.code
                self.repo.log_llm_call(call)
                raise
            call.json_ok = True
            call.latency_ms = int((time.perf_counter() - started) * 1000)
            call.output_chars = len(answer.model_dump_json())
            if answer.terms:
                good = sum(evidence_ok(t.evidence, section_text) for t in answer.terms)
                call.evidence_ok_ratio = good / len(answer.terms)
            self.repo.log_llm_call(call)
            return answer
        raise LLMBadOutput("모델이 형식에 맞는 답을 주지 않았어요. 다시 시도해 주세요.")

    async def _run(
        self, user_id: str, paper: Paper, idx: int, section: Section, level: Level, key: str
    ) -> AnalysisRecord:
        template, version = load_prompt(PROMPT_NAME)
        terms: dict[str, TermOut] = {}
        phrases: dict[str, PhraseOut] = {}
        question: str | None = None
        for chunk in split_chunks(section.markdown)[:MAX_CHUNKS]:
            prompt = Template(template).substitute(
                title=paper.title,
                heading=section.heading,
                level=level,
                level_guide=LEVEL_GUIDES[level],
                section=chunk,
            )
            answer = await self._ask(user_id, key, version, prompt, section.markdown)
            for item in answer.terms:
                name = " ".join(item.term.split())
                if not name or not item.short_def.strip():
                    continue
                pair = _PARENTHESIS.match(name)
                if pair:  # "low-rank adaptation (LoRA)" → 약어도 같은 용어로
                    name = pair.group(1)
                    self.repo.add_alias(pair.group(2).lower(), name.lower())
                lower = self.repo.canonical_term(name.lower())
                terms.setdefault(
                    lower,
                    TermOut(
                        **{**item.model_dump(), "term": name},
                        evidence_ok=evidence_ok(item.evidence, section.markdown),
                    ),
                )
            for phrase in answer.phrases:
                phrases.setdefault(phrase.phrase.lower(), phrase)
            question = question or answer.question
        # 근거가 확인된 것을 먼저 남긴다.
        chosen = sorted(terms.values(), key=lambda t: not t.evidence_ok)[:MAX_TERMS]
        record = AnalysisRecord(
            paper_id=paper.id,
            section_idx=idx,
            model=self.llm.model,
            prompt_version=version,
            level=level,
            terms=chosen,
            phrases=list(phrases.values())[:MAX_PHRASES],
            question=question,
        )
        self.repo.save_analysis(key, record)
        return record

    async def analyze_section(
        self,
        user_id: str,
        paper_id: str,
        idx: int,
        *,
        force: bool = False,
        level: Level = "normal",
    ) -> SectionAnalysis:
        paper = self._paper(user_id, paper_id, idx)
        _, version = load_prompt(PROMPT_NAME)
        key = cache_key(paper.paper_key, idx, self.llm.model, version, level)
        async with self._locks[key]:
            record = None if force else self.repo.get_cached_analysis(key)
            cached = record is not None
            if record is None:
                # 본문은 모델을 부를 때만 필요하다(저장된 해설이면 다시 받지 않는다).
                sections = (await self.load_body(paper)).sections or []
                if idx >= len(sections):
                    raise NotFoundError("섹션을 찾을 수 없어요.")
                record = await self._run(user_id, paper, idx, sections[idx], level, key)
        return self._out(user_id, paper.id, idx, record, key, cached)

    def cached_section(
        self, user_id: str, paper_id: str, idx: int, level: Level = "normal"
    ) -> SectionAnalysis | None:
        """저장된 해설만 돌려준다. LLM을 부르지 않아서 화면을 열 때 써도 된다."""
        paper = self._paper(user_id, paper_id, idx)
        _, version = load_prompt(PROMPT_NAME)
        key = cache_key(paper.paper_key, idx, self.llm.model, version, level)
        record = self.repo.get_cached_analysis(key)
        if record is None:
            return None
        return self._out(user_id, paper.id, idx, record, key, True)

    def _out(
        self,
        user_id: str,
        paper_id: str,
        idx: int,
        record: AnalysisRecord,
        key: str,
        cached: bool,
    ) -> SectionAnalysis:
        # 캐시를 썼어도 '내가 본 용어'는 사용자별로 남긴다.
        names = [self.repo.canonical_term(t.term.lower()) for t in record.terms]
        self.repo.add_occurrences(user_id, paper_id, idx, names)
        for name, term in zip(names, record.terms, strict=True):
            self.repo.index_text(
                user_id, "term", f"{paper_id}:{name}", paper_id, f"{term.term} — {term.short_def}"
            )
        collect_phrases(self.repo, self.clock, user_id, paper_id, record.phrases)
        return SectionAnalysis(
            paper_id=paper_id,
            idx=idx,
            model=record.model,
            provider=self.llm.name,
            prompt_version=record.prompt_version,
            level=record.level,
            cache_key=key,
            cached=cached,
            # 상태는 정식 이름으로 저장되므로 화면도 그 이름(key)으로 찾게 한다.
            terms=[
                term.model_copy(update={"key": name})
                for name, term in zip(names, record.terms, strict=True)
            ],
            phrases=record.phrases,
            question=record.question,
            recall=self._recall(user_id, paper_id, names),
        )

    def _recall(self, user_id: str, paper_id: str, names: list[str]) -> list[RecallNote]:
        """이 낱말들 중 다른 논문에서도 봤고 아직 '알아'가 아닌 것."""
        states = {s.term: s.state for s in self.repo.list_term_states(user_id)}
        notes: list[RecallNote] = []
        for name in dict.fromkeys(names):
            state = states.get(name)
            if state is None or state == "known":
                continue
            for row in self.repo.occurrences(user_id, name):
                other = str(row["paper_id"])
                paper = None if other == paper_id else self.repo.get_paper(user_id, other)
                if paper is not None:
                    notes.append(
                        RecallNote(term=name, state=state, paper_id=other, paper_title=paper.title)
                    )
                    break
        return notes

    def report(
        self, user_id: str, paper_id: str, idx: int, level: Level, term: str, reason: str | None
    ) -> None:
        """'이 설명 틀렸어': 캐시에서 빼고 평가 세트 후보로 남긴다."""
        paper = self._paper(user_id, paper_id, idx)
        _, version = load_prompt(PROMPT_NAME)
        key = cache_key(paper.paper_key, idx, self.llm.model, version, level)
        record = self.repo.get_cached_analysis(key)
        explanation = None
        if record is not None:
            explanation = next((t for t in record.terms if t.term == term), None)
        if explanation is None:
            raise NotFoundError("신고할 설명을 찾을 수 없어요.")
        self.repo.mark_reported(key)
        self.repo.add_report(user_id, key, term, reason)
        line = {
            "reported_at": now_iso(),
            "paper_key": paper.paper_key,
            "heading": paper.heading(idx),
            "model": self.llm.model,
            "prompt_version": version,
            "reason": reason,
            "explanation": explanation.model_dump(),
        }
        self.report_log.parent.mkdir(parents=True, exist_ok=True)
        with self.report_log.open("a", encoding="utf-8") as file:
            file.write(json.dumps(line, ensure_ascii=False) + "\n")
