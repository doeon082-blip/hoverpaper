"""G2: 설치된 Ollama 모델을 평가 세트로 재서 기본 분석 모델을 고른다.

실행(backend에서): uv run python -m bench.g2
기준(docs/spec/26-fixed-decisions.md): JSON 98% · 근거 90% · 섹션당 60초.
순서대로 처음 통과한 모델이 기본값, 하나도 없으면 JSON 성공률이 가장 높은 모델.
"""

import asyncio
import json
import logging
from datetime import date
from pathlib import Path
from typing import Any

import ollama

from app.config import get_settings
from app.llm.ollama_provider import OllamaProvider
from eval.run_eval import (
    DATA_DIR,
    EVIDENCE_TARGET,
    GOLD_PATH,
    JSON_TARGET,
    SECONDS_TARGET,
    evaluate,
    load_documents,
    load_gold,
    table,
)

MODELS = ("gemma4:26b", "qwen3.5:9b", "gemma4:31b")
RESULT_PATH = Path(__file__).parent / "results" / "g2.json"
logger = logging.getLogger("g2")


def choose(rows: list[dict[str, Any]]) -> str | None:
    """통과한 첫 모델, 없으면 JSON 성공률(같으면 근거 비율)이 가장 높은 모델."""
    passed = [r for r in rows if r["passed"]]
    if passed:
        return str(passed[0]["model"])
    if not rows:
        return None
    best = max(rows, key=lambda r: (r["json_ok"], r["evidence_ok"], r["recall"]))
    return str(best["model"])


def save(rows: list[dict[str, Any]], missing: list[str]) -> None:
    result = {
        "date": date.today().isoformat(),
        "criteria": {
            "json_ok": JSON_TARGET,
            "evidence_ok": EVIDENCE_TARGET,
            "seconds_per_section": SECONDS_TARGET,
        },
        "not_installed": missing,
        "models": rows,
        "default_model": choose(rows),
    }
    RESULT_PATH.parent.mkdir(parents=True, exist_ok=True)
    RESULT_PATH.write_text(json.dumps(result, ensure_ascii=False, indent=2) + "\n", "utf-8")


async def run() -> list[dict[str, Any]]:
    settings = get_settings()
    listed = await ollama.AsyncClient(host=settings.ollama_base_url).list()
    installed = {m.model for m in listed.models}
    missing = [m for m in MODELS if m not in installed]
    gold = load_gold(GOLD_PATH)
    documents = load_documents(gold, DATA_DIR)
    if not documents:
        raise SystemExit("data/bench에 HTML이 없어요. 먼저 uv run python -m bench.g1")
    rows: list[dict[str, Any]] = []
    for model in MODELS:
        if model not in installed:
            logger.info("%s: 설치돼 있지 않아 건너뜀", model)
            continue
        logger.info("%s: 시작", model)
        llm = OllamaProvider(settings.ollama_base_url, model)
        rows.append(await evaluate(llm, gold, documents))
        save(rows, missing)
        logger.info("%s: %s", model, rows[-1])
    return rows


def main() -> None:
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(message)s")
    rows = asyncio.run(run())
    logger.info("\n%s", table(rows))
    logger.info("기본 모델: %s", choose(rows))


if __name__ == "__main__":
    main()
