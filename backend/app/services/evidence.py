"""근거 문장이 정말 본문에 있는지 확인한다(환각 표시용)."""

import re
import unicodedata

# 마크다운 표시와 이스케이프는 모델이 베낄 때 빠지기 쉬워 비교에서 뺀다.
_MARKUP = re.compile(r"[\\$*`_#>|]")
_QUOTES = str.maketrans({"’": "'", "‘": "'", "“": '"', "”": '"'})


def normalize(text: str) -> str:
    cleaned = _MARKUP.sub("", unicodedata.normalize("NFKC", text).translate(_QUOTES))
    return " ".join(cleaned.lower().split())


def evidence_ok(evidence: str, section_text: str) -> bool:
    """공백·대소문자를 맞춘 뒤 본문에 그대로 들어 있는지."""
    needle = normalize(evidence).strip(" \"'.")
    return len(needle) >= 8 and needle in normalize(section_text)
