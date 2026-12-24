"""API와 서비스가 함께 쓰는 Pydantic 데이터 모델. 필드 이름은 docs/spec/23-api.md 그대로."""

from datetime import datetime
from typing import Annotated, Any, Literal

from pydantic import AfterValidator, BaseModel, Field

TermKind = Literal["term", "english"]
KnowState = Literal["known", "fuzzy", "unknown"]
Level = Literal["easy", "normal", "deep"]
Grade = Literal["again", "hard", "good"]
SourceKind = Literal["arxiv", "pdf"]
StateSource = Literal["button", "pen"]
ReviewKind = Literal["term", "english", "phrase", "question"]


def _iso_time(value: str) -> str:
    datetime.fromisoformat(value)
    return value


# 밖에서 들어오는 시각과 순번. Postgres의 timestamptz·int 열은 엉뚱한 값을 거절하므로 먼저 거른다.
IsoTime = Annotated[str, AfterValidator(_iso_time)]
Index = Annotated[int, Field(ge=0, le=100_000)]


class Section(BaseModel):
    """저장하는 섹션 한 개."""

    heading: str
    markdown: str


class Paper(BaseModel):
    """저장된 논문(저장소 안에서 쓰는 모양)."""

    id: str
    paper_key: str
    source_kind: SourceKind
    source_ref: str
    title: str
    authors: list[str] = Field(default_factory=list)
    license_url: str | None = None
    sections: list[Section] | None = None
    section_headings: list[str] = Field(default_factory=list)
    reference_items: list[str] = Field(default_factory=list)
    owner_id: str | None = None
    created_at: str

    @property
    def section_count(self) -> int:
        # 저장하지 않은 본문(sections=None)도 제목 목록으로 섹션 수를 안다.
        return len(self.section_headings if self.sections is None else self.sections)

    def heading(self, idx: int) -> str:
        return self.section_headings[idx] if self.sections is None else self.sections[idx].heading


class SectionOut(BaseModel):
    idx: int
    heading: str
    markdown: str
    analyzed: bool = False


class PaperOut(BaseModel):
    id: str
    source_kind: SourceKind
    source_ref: str
    title: str
    authors: list[str]
    license_url: str | None
    sections: list[SectionOut]
    references: list[str] = Field(default_factory=list)
    has_file: bool = False


class PaperSummary(BaseModel):
    id: str
    source_kind: SourceKind
    source_ref: str
    title: str
    authors: list[str]
    section_count: int
    read_count: int
    added_at: str
    last_read_at: str | None


class TermOut(BaseModel):
    term: str
    kind: TermKind
    short_def: str
    in_paper: str = ""
    analogy: str | None = None
    evidence: str = ""
    evidence_ok: bool = False
    pronunciation: str | None = None
    example: str | None = None
    # 상태를 찾는 정식 이름(약어 → 원어). 해설 응답에만 채운다.
    key: str | None = None


class VocabEntry(BaseModel):
    """단어장 한 줄."""

    term: str
    kind: TermKind
    short_def: str = ""
    in_paper: str = ""
    analogy: str | None = None
    pronunciation: str | None = None
    example: str | None = None
    evidence: str = ""  # 본문에서 확인된 문장만
    state: KnowState | None = None
    paper_count: int = 0
    paper_titles: list[str] = Field(default_factory=list)
    key: str = ""  # 상태를 저장하는 정식 이름(약어 → 원어)


class PhraseOut(BaseModel):
    phrase: str
    meaning: str
    example: str | None = None


class RecallNote(BaseModel):
    """다른 논문에서 헷갈렸던 낱말이 이 섹션에도 나옴."""

    term: str
    state: KnowState
    paper_id: str
    paper_title: str


class SectionAnalysis(BaseModel):
    paper_id: str
    idx: int
    model: str
    provider: str
    prompt_version: str
    level: Level
    cache_key: str
    cached: bool
    terms: list[TermOut]
    phrases: list[PhraseOut] = Field(default_factory=list)
    question: str | None = None
    recall: list[RecallNote] = Field(default_factory=list)


class TermState(BaseModel):
    term: str
    kind: TermKind
    state: KnowState
    source: StateSource = "button"
    next_review_at: str | None = None


class AnalysisRecord(BaseModel):
    """공유 캐시에 저장하는 분석 결과."""

    paper_id: str
    section_idx: Index
    model: str
    prompt_version: str
    level: Level
    terms: list[TermOut]
    phrases: list[PhraseOut] = Field(default_factory=list)
    question: str | None = None


class LlmCall(BaseModel):
    user_id: str | None = None
    cache_key: str | None = None
    provider: str
    model: str
    prompt_version: str
    latency_ms: int | None = None
    input_chars: int | None = None
    output_chars: int | None = None
    json_ok: bool
    evidence_ok_ratio: float | None = None
    error: str | None = None


class SyncChange(BaseModel):
    table: str
    row: dict[str, Any]


class SyncPushRequest(BaseModel):
    device_id: str = Field(min_length=1, max_length=80)
    changes: list[SyncChange] = Field(max_length=500)


class SyncRejected(BaseModel):
    table: str
    id: str
    reason: str


class SyncPushResponse(BaseModel):
    applied: int
    rejected: list[SyncRejected]


class SyncPullResponse(BaseModel):
    changes: list[SyncChange]
    next: int


class Device(BaseModel):
    id: str
    name: str
    created_at: str
    last_seen_at: str | None = None
    revoked_at: str | None = None


class ImportResult(BaseModel):
    """다른 앱 필기 가져오기 결과."""

    found: int  # PDF에서 읽은 주석
    imported: int  # 새로 옮긴 것(이미 있던 것은 빼고)


class ExplainFeedback(BaseModel):
    kind: Literal["good", "missing", "wrong"]
    text: str
    evidence: str = ""
    evidence_ok: bool = False  # 근거 문장이 본문에 실제로 있는가


class ExplainResult(BaseModel):
    feedback: list[ExplainFeedback]
    evidence: list[str]  # 본문에서 확인된 근거 문장들


class StudyCard(BaseModel):
    """오늘 복습할 카드 한 장. front를 먼저 보여 주고 back은 누른 뒤에 연다."""

    term: str  # 복습 기록에 남기는 열쇠(질문 카드는 q:<논문>:<섹션>)
    kind: ReviewKind
    front: str
    back: str = ""
    detail: str = ""
    paper_id: str | None = None
    paper_title: str = ""
    section_idx: int | None = None
    wrong_answer: str | None = None
    due_at: str | None = None


class QuizItem(BaseModel):
    term: str
    key: str = ""  # 상태·복습 기록을 남기는 정식 이름
    kind: TermKind
    choices: list[str]
    answer: int
    paper_title: str


class StudyStats(BaseModel):
    """복습 화면 위의 숫자. 아직 기록이 없으면 None."""

    question_accuracy: float | None
    days_to_known: float | None
    retention: float | None
    streak: int
    sections_today: int


class PhraseEntry(BaseModel):
    id: str
    phrase: str
    meaning: str
    example: str | None = None
    paper_id: str | None = None
    paper_title: str = ""


class Readiness(BaseModel):
    percent: int
    first_concepts: list[str]


class SearchHit(BaseModel):
    kind: Literal["highlight", "note", "term", "phrase"]
    ref_id: str
    paper_id: str
    paper_title: str
    text: str
    section_idx: int | None = None
    page: int | None = None


class ReferenceOut(BaseModel):
    n: int
    text: str
    title: str | None = None
    abstract: str | None = None
    note: str | None = None


class AppError(Exception):
    """서비스 계층의 오류. routes가 {detail: {code, message}} 모양으로 바꾼다."""

    status = 400
    code = "BAD_REQUEST"

    def __init__(self, message: str, code: str | None = None) -> None:
        super().__init__(message)
        self.message = message
        if code:
            self.code = code


class AuthError(AppError):
    status = 401
    code = "UNAUTHORIZED"


class ForbiddenError(AppError):
    status = 403
    code = "FORBIDDEN"


class NotFoundError(AppError):
    status = 404
    code = "NOT_FOUND"

    def __init__(self, message: str = "찾을 수 없어요.") -> None:
        super().__init__(message)


class DailyLimitError(AppError):
    status = 429
    code = "DAILY_LIMIT"
