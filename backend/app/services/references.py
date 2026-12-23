"""참고문헌 [n]: 논문에 있는 글은 바로, 초록은 누를 때만 Semantic Scholar에서 찾아 저장한다."""

import hashlib
import logging
import re

import httpx

from app.models import NotFoundError, ReferenceOut
from app.repo.base import Repository

logger = logging.getLogger(__name__)

# 주소는 서버에 적힌 이것 하나뿐. 바뀌는 것은 검색어(제목)뿐이다.
MATCH_URL = "https://api.semanticscholar.org/graph/v1/paper/search/match"
TIMEOUT_SECONDS = 10.0
_QUOTED = re.compile(r"[“\"]([^”\"]{15,})[”\"]")
_SENTENCE_END = re.compile(r"(?<=[a-z0-9)])\.\s+|\?\s+")
_VENUE = re.compile(r"^(in |proceedings|journal)|arxiv|doi|https?:", re.IGNORECASE)


def guess_title(reference: str) -> str:
    """참고문헌 한 줄에서 제목일 것 같은 부분. 못 고르면 앞부분을 그대로 검색한다."""
    text = " ".join(reference.split())
    text = re.sub(r"^\[\d+\]\s*", "", text)
    quoted = _QUOTED.search(text)
    if quoted:
        return quoted.group(1).strip(" .,")
    candidates = []
    for part in (p.strip(" .,") for p in _SENTENCE_END.split(text)):
        words = len(part.split())
        # 쉼표가 촘촘하면 저자 목록이다.
        authors = part.count(",") >= 2 and words / (part.count(",") + 1) < 4
        if words >= 3 and not authors and not _VENUE.search(part):
            candidates.append(part)
    return max(candidates, key=lambda p: len(p.split()), default=text[:300])


class ReferenceService:
    def __init__(self, repo: Repository, transport: httpx.AsyncBaseTransport | None = None) -> None:
        self.repo = repo
        self.transport = transport

    async def get(self, user_id: str, paper_id: str, n: int, *, summary: bool) -> ReferenceOut:
        paper = self.repo.get_paper(user_id, paper_id)
        if paper is None:
            raise NotFoundError("논문을 찾을 수 없어요.")
        if not 1 <= n <= len(paper.reference_items):
            raise NotFoundError("그 번호의 참고문헌이 없어요.")
        out = ReferenceOut(n=n, text=paper.reference_items[n - 1])
        key = hashlib.sha256(out.text.encode()).hexdigest()
        cached = self.repo.get_reference(key)
        if cached is not None:
            out.title, out.abstract = cached["title"], cached["abstract"]
            if not out.abstract:
                out.note = "요약을 찾지 못했어요."
            return out
        if summary:
            await self._fetch(key, out)
        return out

    async def _fetch(self, key: str, out: ReferenceOut) -> None:
        try:
            async with httpx.AsyncClient(transport=self.transport) as client:
                response = await client.get(
                    MATCH_URL,
                    params={"query": guess_title(out.text), "fields": "title,abstract"},
                    timeout=TIMEOUT_SECONDS,
                )
            if response.status_code == 429:
                out.note = "지금은 요청이 많아 요약을 못 가져왔어요. 잠시 뒤 다시 눌러 주세요."
                return
            if response.status_code != 404:
                response.raise_for_status()
                payload = response.json()
                found = (payload.get("data") or [payload])[0]
                out.title, out.abstract = found.get("title"), found.get("abstract")
        except (httpx.HTTPError, ValueError, AttributeError) as error:
            logger.warning("참고문헌 요약 실패: %s", type(error).__name__)
            out.note = "요약 서버에 연결하지 못했어요."
            return
        self.repo.put_reference(key, out.title, out.abstract)
        if not out.abstract:
            out.note = "요약을 찾지 못했어요."
