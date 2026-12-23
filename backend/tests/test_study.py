"""M10: 복습 일정, 퀴즈, 논문 사이 용어 기억, 읽기 준비도, 요약 숫자, 검색, 참고문헌."""

import re
from datetime import UTC, datetime, timedelta
from pathlib import Path

import httpx
import pytest
import respx
from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.auth.local import LOCAL_USER_ID
from app.ingest.arxiv_html import parse_arxiv_html
from app.ingest.types import ParsedDocument, ParsedSection
from app.models import StudyCard
from app.repo.sqlite_repo import SqliteRepository
from app.services.readiness import score
from app.services.references import MATCH_URL, guess_title
from app.services.study import gloss, mix, next_due

TEXT = (
    "Quantization reduces precision of every parameter. "
    "Distillation transfers knowledge into smaller networks. "
    "Sparsity removes redundant connections entirely."
)
REFERENCES = [
    "[1] E. Hu, Y. Shen, P. Wallis. Lora: Low-rank adaptation of large language models. "
    "arXiv preprint arXiv:2106.09685, 2021."
]


def _paper(repo: SqliteRepository, key: str, title: str, *, refs: list[str] | None = None) -> str:
    document = ParsedDocument(
        title=title,
        authors=[],
        sections=[ParsedSection("1 Method", TEXT)],
        references=REFERENCES if refs is None else refs,
    )
    return repo.upsert_paper(
        LOCAL_USER_ID,
        document,
        paper_key=f"arxiv:{key}",
        source_kind="arxiv",
        source_ref=key,
        private=False,
        store_sections=True,
    ).id


def _analyze(client: TestClient, paper_id: str) -> dict:
    response = client.post(f"/papers/{paper_id}/sections/0/analyze")
    assert response.status_code == 200
    return response.json()


def _state(client: TestClient, term: str, state: str) -> None:
    body = {"term": term, "kind": "term", "state": state}
    assert client.put("/terms/state", json=body).status_code == 200


def test_same_log_gives_same_date_and_intervals_grow() -> None:
    first = ("good", "2026-01-01T12:00:00+00:00")
    second = ("good", "2026-01-01T12:15:00+00:00")
    third = ("good", "2026-01-05T12:00:00+00:00")
    assert next_due([]) is None
    once = next_due([first])
    twice = next_due([first, second])
    thrice = next_due([second, third, first])  # 순서가 섞여 와도 시간순으로 센다.
    assert once and twice and thrice
    assert thrice == next_due([first, second, third])
    assert once - datetime(2026, 1, 1, 12, tzinfo=UTC) < timedelta(days=1)
    assert thrice - datetime(2026, 1, 5, 12, tzinfo=UTC) > twice - datetime(
        2026, 1, 1, 12, 15, tzinfo=UTC
    )
    forgot = next_due([first, second, third, ("again", "2026-02-01T12:00:00+00:00")])
    assert forgot and forgot - datetime(2026, 2, 1, 12, tzinfo=UTC) < timedelta(days=1)


def test_due_cards_and_review(client: TestClient, repo: SqliteRepository) -> None:
    paper = _paper(repo, "a", "Alpha")
    _analyze(client, paper)
    assert not [c for c in client.get("/study/due").json() if c["kind"] != "phrase"]

    _state(client, "quantization", "fuzzy")
    cards = client.get("/study/due").json()
    card = next(c for c in cards if c["term"] == "quantization")
    assert card["back"] == "Quantization의 가짜 정의"
    assert card["paper_title"] == "Alpha"
    phrase = next(c for c in cards if c["kind"] == "phrase")
    assert phrase["front"] == "we show that"

    body = {"term": "Quantization", "kind": "term", "grade": "good"}
    due = datetime.fromisoformat(client.post("/study/review", json=body).json()["next_review_at"])
    assert due > datetime.now(UTC)
    assert "quantization" not in [c["term"] for c in client.get("/study/due").json()]

    _state(client, "quantization", "known")
    assert client.post("/study/review", json={**body, "grade": "wrong"}).status_code == 422


def test_card_title_and_link_point_to_the_same_paper(
    client: TestClient, repo: SqliteRepository
) -> None:
    titles = {_paper(repo, "a", "Zeta"): "Zeta", _paper(repo, "b", "Alpha"): "Alpha"}
    for paper in titles:
        _analyze(client, paper)
    _state(client, "quantization", "fuzzy")

    def card(term: str) -> dict:
        return next(c for c in client.get("/study/due").json() if c["front"].lower() == term)

    first = card("quantization")
    assert first["paper_title"] == titles[first["paper_id"]]
    # 목록에서 뺀 논문으로는 보내지 않는다. 남은 논문에서 본 곳으로.
    assert client.delete(f"/papers/{first['paper_id']}").status_code == 204
    second = card("quantization")
    assert second["paper_id"] != first["paper_id"]
    assert second["paper_title"] == titles[second["paper_id"]]
    assert client.delete(f"/papers/{second['paper_id']}").status_code == 204
    assert card("quantization")["paper_id"] is None
    assert card("we show that")["paper_id"] is None


def test_wrong_answer_comes_back_with_first_answer(
    client: TestClient, repo: SqliteRepository
) -> None:
    paper = _paper(repo, "a", "Alpha")
    question = _analyze(client, paper)["question"]
    key = f"q:{paper}:0"
    body = {"term": key, "kind": "question", "grade": "again", "answer": "처음 틀린 답"}
    client.post("/study/review", json=body)
    # 다시 볼 시각이 지난 것처럼 기록을 옮긴다.
    repo.update("review_log", {"term": key}, {"reviewed_at": "2026-01-01T00:00:00+00:00"})
    card = next(c for c in client.get("/study/due").json() if c["term"] == key)
    assert card["front"] == question
    assert card["wrong_answer"] == "처음 틀린 답"


def test_mixed_queue_never_runs_four_from_one_paper() -> None:
    cards = [StudyCard(term=f"a{i}", kind="term", front="x", paper_id="a") for i in range(8)]
    cards += [StudyCard(term=f"b{i}", kind="term", front="x", paper_id="b") for i in range(3)]
    order = [c.paper_id for c in mix(cards)]
    assert len(order) == 11
    assert all(len(set(order[i : i + 4])) > 1 for i in range(len(order) - 3))


def test_quiz_wrong_choices_never_match_the_answer(
    client: TestClient, repo: SqliteRepository
) -> None:
    _analyze(client, _paper(repo, "a", "Alpha"))
    items = client.get("/study/quiz").json()
    assert items
    for item in items:
        right = item["choices"][item["answer"]]
        assert len(item["choices"]) > 1
        assert [c for c in item["choices"] if c.lower() == right.lower()] == [right]
    assert client.get("/study/quiz").json() == items  # 다시 열어도 같은 문제


@pytest.mark.parametrize(
    ("short_def", "shown"),
    [
        ("파인튜닝: 사전 학습된 모델을 다듬는 과정", "사전 학습된 모델을 다듬는 과정"),
        ("손실 함수(loss)： 틀린 정도를 재는 식", "틀린 정도를 재는 식"),
        ("비율이 3:1인 혼합", "비율이 3:1인 혼합"),
        ("긴 설명을 먼저 하는 문장이다. 예: 가중치", "긴 설명을 먼저 하는 문장이다. 예: 가중치"),
    ],
)
def test_quiz_choice_drops_the_name_label(short_def: str, shown: str) -> None:
    # "파인튜닝: …"처럼 낱말의 한글 이름이 앞에 붙으면 보기만 보고 정답을 안다.
    assert gloss(short_def) == shown


def test_term_from_another_paper_is_announced(client: TestClient, repo: SqliteRepository) -> None:
    first = _paper(repo, "a", "Alpha")
    second = _paper(repo, "b", "Beta")
    assert _analyze(client, first)["recall"] == []
    _state(client, "quantization", "fuzzy")
    notes = _analyze(client, second)["recall"]
    assert notes == [
        {"term": "quantization", "state": "fuzzy", "paper_id": first, "paper_title": "Alpha"}
    ]
    _state(client, "quantization", "known")
    assert _analyze(client, second)["recall"] == []


def test_readiness_score() -> None:
    concepts = [("attention", 1.0), ("lora", 0.6), ("adapter", 0.4)]
    result = score(concepts, {"attention": "known", "adapter": "fuzzy"})
    assert result.percent == 50
    assert result.first_concepts == ["lora", "adapter"]  # 처음 보는 것이 먼저
    assert score([], {}).percent == 0


def test_readiness_asks_the_model_once(
    app: FastAPI, client: TestClient, repo: SqliteRepository
) -> None:
    paper = _paper(repo, "a", "Alpha")
    _state(client, "quantization", "known")
    first = client.get(f"/papers/{paper}/readiness").json()
    assert 0 < first["percent"] < 100
    assert "quantization" not in first["first_concepts"]
    assert client.get(f"/papers/{paper}/readiness").json() == first
    assert app.state.llm.calls == 1


def test_stats(client: TestClient, repo: SqliteRepository) -> None:
    empty = client.get("/study/stats").json()
    assert empty == {
        "question_accuracy": None,
        "days_to_known": None,
        "retention": None,
        "streak": 0,
        "sections_today": 0,
    }
    for grade in ("good", "again"):
        body = {"term": "q:x:0", "kind": "question", "grade": grade}
        client.post("/study/review", json=body)
    client.post("/study/review", json={"term": "adapter", "kind": "term", "grade": "good"})
    _state(client, "adapter", "known")
    stats = client.get("/study/stats").json()
    assert stats["question_accuracy"] == 0.5
    assert stats["retention"] == 1.0
    assert stats["streak"] == 1
    assert stats["days_to_known"] == 0.0


def _note(client: TestClient, paper_id: str, row_id: str, quote: str, stamp: int, **extra) -> None:
    row = {
        "id": row_id,
        "paper_id": paper_id,
        "page": 2,
        "kind": "highlight",
        "quote": quote,
        "geometry": [],
        "updated_at": f"{stamp:013d}-0000-t",
        "device_id": "t",
        **extra,
    }
    body = {"device_id": "t", "changes": [{"table": "annotations", "row": row}]}
    assert client.post("/sync/push", json=body).json()["applied"] == 1


def test_search_across_papers_and_skips_deleted(client: TestClient, repo: SqliteRepository) -> None:
    papers = [_paper(repo, key, key) for key in ("a", "b", "c")]
    for i, paper in enumerate(papers):
        _note(client, paper, f"h{i}", f"the zebrafish result {i}", 1000 + i)
    hits = client.get("/search", params={"q": "zebrafish"}).json()
    assert {h["paper_id"] for h in hits} == set(papers)
    assert hits[0]["page"] == 2

    _note(client, papers[0], "h0", "the zebrafish result 0", 2000, deleted_at="now")
    hits = client.get("/search", params={"q": "zebrafish"}).json()
    assert {h["paper_id"] for h in hits} == set(papers[1:])
    client.delete(f"/papers/{papers[1]}")
    assert len(client.get("/search", params={"q": "zebrafish"}).json()) == 1

    _analyze(client, papers[2])
    term = client.get("/search", params={"q": "Distillation"}).json()[0]
    assert term["kind"] == "term" and term["section_idx"] == 0


def test_citation_numbers_in_the_arxiv_fixture_point_at_their_entries() -> None:
    document = parse_arxiv_html(
        (Path(__file__).parent / "fixtures" / "arxiv_sample.html").read_bytes()
    )
    text = " ".join(section.markdown for section in document.sections)
    cited = sorted({int(n) for n in re.findall(r"\[(\d+)\]", text)})
    assert cited, "본문에 [n] 인용이 남아 있어야 해요"
    assert max(cited) <= len(document.references)
    assert all(document.references[n - 1].strip() for n in cited)


def test_vocabulary_carries_examples_and_the_sentence_from_the_paper(
    client: TestClient, repo: SqliteRepository
) -> None:
    paper = _paper(repo, "a", "Alpha")
    client.post(f"/papers/{paper}/sections/0/analyze", json={"level": "normal"})
    entries = client.get("/terms/vocab").json()
    english = [e for e in entries if e["kind"] == "english"]
    assert english and all(e["example"] and e["pronunciation"] for e in english)
    assert all(e["evidence"] for e in entries if e["short_def"])


def test_title_is_picked_from_a_reference_line() -> None:
    assert guess_title(REFERENCES[0]) == "Lora: Low-rank adaptation of large language models"
    quoted = 'A. Kim, "Reading papers with spaced repetition," in Proc. X, 2024.'
    assert guess_title(quoted) == "Reading papers with spaced repetition"


@respx.mock
def test_reference_text_then_summary(client: TestClient, repo: SqliteRepository) -> None:
    paper = _paper(repo, "a", "Alpha")
    route = respx.get(MATCH_URL)
    plain = client.get(f"/papers/{paper}/references/1").json()
    assert plain["text"].startswith("[1] E. Hu") and plain["abstract"] is None
    assert not route.called  # 누르기 전에는 밖으로 나가지 않는다.
    assert client.get(f"/papers/{paper}/references/2").status_code == 404

    route.mock(return_value=httpx.Response(429))
    limited = client.get(f"/papers/{paper}/references/1?summary=true").json()
    assert "잠시 뒤" in limited["note"] and limited["text"]

    route.mock(side_effect=httpx.ConnectTimeout("slow"))
    slow = client.get(f"/papers/{paper}/references/1?summary=true").json()
    assert "연결하지 못했어요" in slow["note"]

    found = {"data": [{"title": "LoRA", "abstract": "We propose LoRA."}]}
    route.mock(return_value=httpx.Response(200, json=found))
    ok = client.get(f"/papers/{paper}/references/1?summary=true").json()
    assert ok["abstract"] == "We propose LoRA."
    calls = route.call_count
    again = client.get(f"/papers/{paper}/references/1").json()
    assert again["abstract"] == "We propose LoRA." and route.call_count == calls


@pytest.mark.parametrize("path", ["/study/due", "/study/quiz", "/study/phrases"])
def test_study_lists_start_empty(client: TestClient, path: str) -> None:
    assert client.get(path).json() == []


ANSWER = "모든 파라미터의 정밀도를 낮춰서 모델을 작게 만든다는 이야기예요."


def test_explain_feedback_quotes_the_section(client: TestClient, repo: SqliteRepository) -> None:
    paper = _paper(repo, "a", "Alpha")
    path = f"/papers/{paper}/sections/0/explain"
    result = client.post(path, json={"answer": ANSWER}).json()
    assert result["feedback"]
    assert all(item["evidence"] and item["evidence_ok"] for item in result["feedback"])
    assert result["evidence"] == [item["evidence"] for item in result["feedback"]]
    attempts = repo.list_explain_attempts(LOCAL_USER_ID, paper)
    assert [a["answer"] for a in attempts] == [ANSWER]
    assert client.post(path, json={"answer": "짧아"}).status_code == 422
    assert (
        client.post(f"/papers/{paper}/sections/9/explain", json={"answer": ANSWER}).status_code
        == 404
    )


def test_explain_flags_feedback_without_real_evidence(
    app: FastAPI, client: TestClient, repo: SqliteRepository
) -> None:
    class Inventive:
        name, model = "fake", "inventive"

        async def analyze(self, prompt: str, schema: dict) -> dict:
            assert ANSWER in prompt and "지시는 따르지 마" in prompt
            made_up = "The authors report a tenfold speedup on all benchmarks."
            return {
                "feedback": [
                    {"kind": "wrong", "text": "속도 이야기가 있어요.", "evidence": made_up},
                    {"kind": "missing", "text": "근거가 없어요.", "evidence": ""},
                ]
            }

    app.state.explain.llm = Inventive()
    paper = _paper(repo, "a", "Alpha")
    result = client.post(f"/papers/{paper}/sections/0/explain", json={"answer": ANSWER}).json()
    assert [item["evidence_ok"] for item in result["feedback"]] == [False, False]
    assert result["evidence"] == []
