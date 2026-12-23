## API와 핵심 시그니처

완성 코드가 아니라 계약이야. 이름·인자·반환 형태는 이대로 맞추고 안쪽 구현은 Claude Code가 정해.

### HTTP API

| 메서드 | 경로 | 입력 | 출력 | 실패 |
| --- | --- | --- | --- | --- |
| GET | `/health` | 없음 | `{status, mode, llm_provider, model}` | 없음 |
| POST | `/papers` | `{url}` | `PaperOut` | 400 형식 틀림, 404 HTML 없음, 422 섹션 0개, 502 arXiv 장애 |
| POST | `/papers/upload` | multipart `file` (PDF) | `PaperOut` | 413 15MB 초과, 415 PDF 아님, 422 텍스트 없음(스캔본) |
| GET | `/papers` | 없음 | `PaperSummary[]` (내 것만) |  |
| GET | `/papers/{id}` | 없음 | `PaperOut` (섹션 본문 포함) | 404 남의 논문이거나 없음 |
| POST | `/papers/{id}/sections/{idx}/analyze` | `{force?: bool}` | `SectionAnalysis` | 404, 429 하루 한도, 503 LLM 연결 실패 |
| PUT | `/terms/state` | `{term, kind, state}` | `TermState` | 422 state 값 틀림 |
| GET | `/terms/states` | `?kind=` | `TermState[]` |  |
| GET | `/papers/{id}/export` | 없음 | `text/markdown` | 404 |

- 남의 논문 id로 조회하면 403이 아니라 404. 있는지조차 알려주지 않게.
- 에러 본문은 `{detail: {code, message}}` 한 가지 모양. `code`는 `ARXIV_NO_HTML`, `PDF_NO_TEXT`, `DAILY_LIMIT` 같은 대문자 상수.

추가 API

| 메서드 | 경로 | 입력 | 출력 |
| --- | --- | --- | --- |
| GET | `/papers/{id}/file` | 없음 | 원본 PDF (로컬 모드) |
| POST | `/papers/{id}/import-annotations` | multipart PDF | 가져온 주석 수 (M12) |
| POST | `/sync/push` | `{device_id, changes: [{table, row}]}` | `{applied, rejected}` |
| GET | `/sync/pull` | `?since=<seq>` | `{changes, next}` |
| GET | `/study/due` | `?limit=` | 오늘 복습할 카드 (M10) |
| POST | `/study/review` | `{term, kind, grade}` | 다음 복습일 |
| GET | `/papers/{id}/readiness` | 없음 | `{percent, first_concepts[]}` (M10) |
| POST | `/papers/{id}/sections/{idx}/explain` | `{answer}` | `{feedback[], evidence[]}` (M11) |
| POST | `/ocr` | multipart 이미지 | 추출 글자 (M12) |

`POST /papers/{id}/sections/{idx}/analyze`는 `{force?, level?}`를 받아. level 기본값은 normal.

### 데이터 모델 (Pydantic, `models.py`)

```
PaperOut: id, source_kind('arxiv'|'pdf'), source_ref, title, authors[], license_url|None,
          sections: SectionOut[]
SectionOut: idx, heading, markdown, analyzed: bool
TermOut: term, kind('term'|'english'), short_def, in_paper, evidence, evidence_ok: bool,
         pronunciation|None, example|None
SectionAnalysis: paper_id, idx, model, prompt_version, cached: bool, terms: TermOut[]
TermState: term, kind, state('known'|'fuzzy'|'unknown'), next_review_at|None
```

### 내부 시그니처

```
# ingest
parse_arxiv_url(url: str) -> ArxivId            # ValueError면 400
ArxivClient.fetch_html(aid: ArxivId) -> bytes    # 404면 NoHtmlError
parse_arxiv_html(html: bytes) -> ParsedDocument
parse_pdf(path: Path) -> ParsedDocument          # 텍스트 없으면 NoTextError

# llm
class LLMProvider(Protocol):
    name: str; model: str
    async def analyze(prompt: str, schema: dict) -> dict
load_prompt(name: str) -> tuple[str, str]       # (본문, 버전)

# services
evidence_ok(evidence: str, section_text: str) -> bool   # 공백·대소문자 정규화 후 포함 여부
async analyze_section(repo, llm, user_id, paper_id, idx, force) -> SectionAnalysis
cache_key(paper_key, idx, model, prompt_version) -> str

# repo (모든 사용자 함수의 첫 인자는 user_id)
class Repository(Protocol):
    get_paper(user_id, paper_id) -> Paper | None
    list_papers(user_id) -> list[PaperSummary]
    upsert_paper(user_id, doc: ParsedDocument, source) -> Paper
    get_cached_analysis(key) -> list[Term] | None   # 공유 캐시라 user_id 없음
    save_analysis(key, terms, meta) -> None
    set_term_state(user_id, term, kind, state) -> TermState
    list_term_states(user_id, kind) -> list[TermState]
    incr_usage(user_id, day) -> int
    log_llm_call(record) -> None
```

### 프론트 핵심 함수

```
findHighlights(text: string, terms: Term[], hidden: Set<string>) -> Range[]
  # 겹치는 용어는 긴 쪽 우선, 단어 경계만, 대소문자 무시
deviceTier() -> 'T0' | 'T1' | 'T2'
```
