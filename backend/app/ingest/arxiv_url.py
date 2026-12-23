"""arXiv 주소에서 ID와 버전만 뽑는다. 사용자가 준 URL로는 절대 요청하지 않는다(SSRF 방지)."""

import re
from dataclasses import dataclass
from urllib.parse import urlsplit

# 새 형식 2106.09685v2, 옛 형식 hep-th/9901001 또는 math.GT/0309136
# re.ASCII: \d가 전각 숫자 같은 것까지 받지 않게.
_NEW_ID = re.compile(r"(\d{2}(?:0[1-9]|1[0-2])\.\d{4,5})(v[1-9]\d{0,2})?", re.ASCII)
_OLD_ID = re.compile(r"([a-z]+(?:-[a-z]+)?(?:\.[A-Z]{2})?/\d{7})(v[1-9]\d{0,2})?", re.ASCII)
_ARXIV_PATHS = ("abs/", "pdf/", "html/", "format/")
_ALPHAXIV_PATHS = ("abs/", "pdf/", "overview/")
# 받는 호스트 → 번호 앞 경로. 다른 읽기 사이트의 링크도 번호만 뽑고, 그 주소로는 요청하지 않는다.
_PATHS_BY_HOST = {
    "arxiv.org": _ARXIV_PATHS,
    "www.arxiv.org": _ARXIV_PATHS,
    "export.arxiv.org": _ARXIV_PATHS,
    "browse.arxiv.org": _ARXIV_PATHS,
    "alphaxiv.org": _ALPHAXIV_PATHS,
    "www.alphaxiv.org": _ALPHAXIV_PATHS,
    "huggingface.co": ("papers/",),
}


@dataclass(frozen=True)
class ArxivId:
    """arXiv 식별자. version은 'v1' 같은 값이거나 빈 문자열(최신)."""

    id: str
    version: str = ""

    def __str__(self) -> str:
        return f"{self.id}{self.version}"


def _match_id(text: str) -> ArxivId:
    match = _NEW_ID.fullmatch(text) or _OLD_ID.fullmatch(text)
    if match is None:
        raise ValueError("arXiv 논문 번호를 찾지 못했어요.")
    return ArxivId(match.group(1), match.group(2) or "")


def parse_arxiv_url(url: str) -> ArxivId:
    """arXiv 링크, 'arXiv:번호', 번호만 받는다. 그 밖의 주소는 ValueError."""
    text = url.strip()
    if not text or len(text) > 300 or any(c.isspace() for c in text):
        raise ValueError("arXiv 링크를 확인해 주세요.")
    if text.lower().startswith("arxiv:"):
        return _match_id(text[6:])
    # 'arxiv.org/abs/..'처럼 앞부분 없이 붙여 넣은 주소도 받는다.
    if "://" not in text and not text.lower().startswith(tuple(f"{h}/" for h in _PATHS_BY_HOST)):
        return _match_id(text)
    parts = urlsplit(text if "://" in text else f"https://{text}")
    prefixes = _PATHS_BY_HOST.get(parts.netloc.lower())
    if parts.scheme not in ("http", "https") or prefixes is None:
        # netloc 전체를 비교하므로 user@host, 포트, 비슷한 도메인은 모두 걸러진다.
        raise ValueError("arxiv.org 링크만 넣을 수 있어요.")
    path = parts.path.lstrip("/")
    for prefix in prefixes:
        if path.startswith(prefix):
            rest = path.removeprefix(prefix).rstrip("/")
            return _match_id(rest.removesuffix(".pdf"))
    raise ValueError("arXiv 논문 페이지 링크(abs, pdf, html)를 넣어 주세요.")
