"""G2 모델 고르기 규칙."""

from typing import Any

from bench.g2 import choose


def _row(model: str, passed: bool, json_ok: float) -> dict[str, Any]:
    return {
        "model": model,
        "passed": passed,
        "json_ok": json_ok,
        "evidence_ok": 0.9,
        "recall": 0.5,
    }


def test_first_passing_model_wins() -> None:
    rows = [_row("a", False, 1.0), _row("b", True, 0.99), _row("c", True, 1.0)]
    assert choose(rows) == "b"


def test_without_a_pass_the_best_json_rate_wins() -> None:
    assert choose([_row("a", False, 0.5), _row("b", False, 0.9)]) == "b"
    assert choose([]) is None
