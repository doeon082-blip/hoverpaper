"""평가 도구: 정답 45개 형식, fake 모델로 표 만들기."""

from pathlib import Path

import pytest

from app.llm.fake_provider import FakeProvider
from eval.run_eval import (
    GOLD_PATH,
    GoldTerm,
    evaluate,
    load_documents,
    load_gold,
    main,
    same_term,
    table,
)

SAMPLE = Path(__file__).parent / "fixtures" / "arxiv_sample.html"


def test_gold_has_45_terms() -> None:
    gold = load_gold(GOLD_PATH)
    assert len(gold) == 45
    assert len({(g.paper, g.section) for g in gold}) == 9
    assert {g.kind for g in gold} == {"term", "english"}


def test_same_term() -> None:
    assert same_term("Retrievers", "retriever")
    assert same_term("long range dependencies", "long-range dependencies")
    assert same_term("the Adam optimizer", "Adam optimizer")
    assert not same_term("Adam", "Adamax")
    assert not same_term("set", "reset")


async def test_evaluate_with_fake(tmp_path: Path) -> None:
    (tmp_path / "0000.00000.html").write_bytes(SAMPLE.read_bytes())
    gold = [
        GoldTerm("0000.00000", "1 Introduction", "widget", "term"),
        GoldTerm("0000.00000", "1 Introduction", "matrix", "term"),
        GoldTerm("9999.99999", "1 Introduction", "absent", "term"),
    ]
    documents = load_documents(gold, tmp_path)
    assert list(documents) == ["0000.00000"]
    row = await evaluate(FakeProvider(), gold, documents)
    assert row["sections"] == 1 and row["gold_terms"] == 2
    assert row["json_ok"] == 1.0 and row["recall"] > 0 and row["evidence_ok"] > 0
    assert "| fake-1 |" in table([row])


def test_main_prints_table(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    (tmp_path / "0000.00000.html").write_bytes(SAMPLE.read_bytes())
    gold = tmp_path / "gold.jsonl"
    gold.write_text(
        '{"paper": "0000.00000", "section": "2 Method", "term": "update", "kind": "term"}\n'
    )
    out = tmp_path / "out.json"
    monkeypatch.setattr(
        "sys.argv",
        ["run_eval", "--gold", str(gold), "--data-dir", str(tmp_path), "--out", str(out)],
    )
    main()
    assert "| model |" in capsys.readouterr().out
    assert out.is_file()
