"""backend/prompts의 프롬프트 파일을 읽는다. 파일 이름의 vN이 캐시 키에 들어간다."""

import re
from functools import lru_cache
from pathlib import Path

PROMPT_DIR = Path(__file__).resolve().parents[2] / "prompts"


@lru_cache
def load_prompt(name: str) -> tuple[str, str]:
    """(본문, 버전). 같은 이름이 여러 개면 번호가 가장 큰 것."""
    found: list[tuple[int, Path]] = []
    for path in PROMPT_DIR.glob(f"{name}.v*.md"):
        match = re.fullmatch(rf"{re.escape(name)}\.v(\d+)\.md", path.name)
        if match:
            found.append((int(match.group(1)), path))
    if not found:
        raise FileNotFoundError(f"프롬프트 파일이 없어요: {name}")
    number, path = max(found)
    return path.read_text(encoding="utf-8"), f"v{number}"
