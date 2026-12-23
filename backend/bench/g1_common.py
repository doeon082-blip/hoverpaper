"""G1에서 오케스트레이터와 워커가 함께 쓰는 경로와 수식 세기."""

import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
DATA_DIR = ROOT / "data" / "bench"
RESULT_DIR = DATA_DIR / "results"

_DISPLAY = re.compile(r"(?<!\\)\$\$(.+?)(?<!\\)\$\$", re.DOTALL)
_INLINE = re.compile(r"(?<![\\$])\$(?!\$)((?:\\.|[^$\\\n])+?)\$(?!\$)")


def count_formulas(markdown: str) -> tuple[int, int]:
    """(전체 수식 수, 별도 줄 수식 수). HTML 정답과 파서 결과를 같은 방식으로 센다."""
    display = len(_DISPLAY.findall(markdown))
    inline = len(_INLINE.findall(_DISPLAY.sub(" ", markdown)))
    return display + inline, display
