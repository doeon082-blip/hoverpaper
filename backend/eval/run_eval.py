"""평가 세트(정답 용어 45개, 섹션 9개)로 모델을 잰다.

실행(backend에서):
    uv run python -m eval.run_eval --provider fake
    uv run python -m eval.run_eval --provider ollama --model qwen3.5:9b

섹션 본문은 저장소에 넣지 않고, G1에서 받아 둔 data/bench/<arXiv id>.html에서 읽는다.
"""

import argparse
import asyncio
import json
import re
import time
from dataclasses import dataclass
from pathlib import Path
from typing import Any

from app.config import get_settings
from app.ingest.arxiv_html import parse_arxiv_html
from app.ingest.types import IngestError, ParsedDocument
from app.llm.base import LLMError, LLMProvider
from app.llm.fake_provider import FakeProvider
from app.llm.ollama_provider import OllamaProvider
from app.repo.sqlite_repo import SqliteRepository
from app.services.analyze import Analyzer
from app.sync.clock import Clock

BACKEND = Path(__file__).resolve().parents[1]
GOLD_PATH = BACKEND / "eval" / "gold.jsonl"
DATA_DIR = BACKEND.parent / "data" / "bench"
# docs/spec/26-fixed-decisions.md의 G2 기준
JSON_TARGET = 0.98
EVIDENCE_TARGET = 0.90
SECONDS_TARGET = 60.0


@dataclass(frozen=True)
class GoldTerm:
    paper: str
    section: str
    term: str
    kind: str


def load_gold(path: Path) -> list[GoldTerm]:
    lines = path.read_text(encoding="utf-8").splitlines()
    return [GoldTerm(**json.loads(line)) for line in lines if line.strip()]


def _plain(heading: str) -> str:
    return heading.replace("’", "'")


def load_documents(gold: list[GoldTerm], data_dir: Path) -> dict[str, ParsedDocument]:
    """정답에 나온 논문의 HTML을 읽는다. 없는 논문은 빠진다."""
    documents: dict[str, ParsedDocument] = {}
    for paper in dict.fromkeys(g.paper for g in gold):
        path = data_dir / f"{paper}.html"
        if not path.is_file():
            continue
        try:
            documents[paper] = parse_arxiv_html(path.read_bytes())
        except IngestError:
            continue
    return documents


def _key(term: str) -> str:
    words = re.sub(r"[^a-z0-9]+", " ", term.lower()).split()
    return " ".join(w.removesuffix("s") if len(w) > 3 else w for w in words)


def same_term(predicted: str, expected: str) -> bool:
    """단수·복수와 하이픈 차이를 무시하고, 한쪽이 다른 쪽을 통째로 품으면 같은 용어."""
    a, b = _key(predicted), _key(expected)
    if a == b:
        return True
    short, long = sorted((a, b), key=len)
    return len(short) >= 4 and f" {short} " in f" {long} "


async def evaluate(
    llm: LLMProvider, gold: list[GoldTerm], documents: dict[str, ParsedDocument]
) -> dict[str, Any]:
    """운영과 같은 분석 코드를 메모리 DB에서 돌려 지표를 낸다."""
    repo = SqliteRepository(":memory:")
    analyzer = Analyzer(
        repo, llm, daily_limit=10**9, report_log=Path("unused.jsonl"), clock=Clock("eval")
    )
    ids = {
        paper: repo.upsert_paper(
            "eval",
            document,
            paper_key=f"eval:{paper}",
            source_kind="arxiv",
            source_ref=paper,
            private=False,
            store_sections=True,
        ).id
        for paper, document in documents.items()
    }
    sections = list(dict.fromkeys((g.paper, g.section) for g in gold if g.paper in documents))
    predicted = matched = evidence = found = expected_total = failures = 0
    seconds: list[float] = []
    for paper, heading in sections:
        headings = [_plain(s.heading) for s in documents[paper].sections]
        if _plain(heading) not in headings:
            continue
        expected = [g.term for g in gold if (g.paper, g.section) == (paper, heading)]
        expected_total += len(expected)
        started = time.perf_counter()
        try:
            result = await analyzer.analyze_section(
                "eval", ids[paper], headings.index(_plain(heading)), force=True
            )
        except LLMError as error:
            failures += 1
            print(f"실패: {paper} {heading}: {error.code} {error.message}")
            continue
        finally:
            seconds.append(time.perf_counter() - started)
        names = [t.term for t in result.terms]
        predicted += len(names)
        evidence += sum(t.evidence_ok for t in result.terms)
        matched += sum(any(same_term(n, e) for e in expected) for n in names)
        found += sum(any(same_term(n, e) for n in names) for e in expected)
    calls = repo.select("llm_calls", {})
    repo.close()

    def ratio(part: int, whole: int) -> float:
        return round(part / whole, 3) if whole else 0.0

    result_row: dict[str, Any] = {
        "model": llm.model,
        "provider": llm.name,
        "sections": len(seconds),
        "gold_terms": expected_total,
        "precision": ratio(matched, predicted),
        "recall": ratio(found, expected_total),
        "evidence_ok": ratio(evidence, predicted),
        "json_ok": ratio(sum(bool(c["json_ok"]) for c in calls), len(calls)),
        "failures": failures,
        "seconds_per_section": round(sum(seconds) / len(seconds), 1) if seconds else 0.0,
    }
    result_row["passed"] = bool(
        seconds
        and result_row["json_ok"] >= JSON_TARGET
        and result_row["evidence_ok"] >= EVIDENCE_TARGET
        and result_row["seconds_per_section"] <= SECONDS_TARGET
    )
    return result_row


COLUMNS = (
    "model",
    "sections",
    "precision",
    "recall",
    "evidence_ok",
    "json_ok",
    "failures",
    "seconds_per_section",
    "passed",
)


def table(rows: list[dict[str, Any]]) -> str:
    lines = ["| " + " | ".join(COLUMNS) + " |", "|" + " --- |" * len(COLUMNS)]
    lines += ["| " + " | ".join(str(row[c]) for c in COLUMNS) + " |" for row in rows]
    return "\n".join(lines)


def build_provider(provider: str, model: str | None) -> LLMProvider:
    if provider == "fake":
        return FakeProvider()
    settings = get_settings()
    return OllamaProvider(settings.ollama_base_url, model or settings.ollama_model)


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--provider", choices=["fake", "ollama"], default="fake")
    parser.add_argument("--model")
    parser.add_argument("--gold", type=Path, default=GOLD_PATH)
    parser.add_argument("--data-dir", type=Path, default=DATA_DIR)
    parser.add_argument("--out", type=Path)
    args = parser.parse_args()

    gold = load_gold(args.gold)
    documents = load_documents(gold, args.data_dir)
    missing = sorted({g.paper for g in gold} - set(documents))
    if missing:
        print(f"HTML이 없어 뺀 논문: {', '.join(missing)} (먼저 uv run python -m bench.g1)")
    if not documents:
        raise SystemExit(1)
    row = asyncio.run(evaluate(build_provider(args.provider, args.model), gold, documents))
    print(table([row]))
    if args.out:
        args.out.parent.mkdir(parents=True, exist_ok=True)
        args.out.write_text(json.dumps(row, ensure_ascii=False, indent=2), encoding="utf-8")


if __name__ == "__main__":
    main()
