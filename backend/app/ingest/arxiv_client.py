"""arXiv에서 HTML·PDF를 받는다. 3초에 1번, 동시 1개, 10초 제한, 15MB 상한."""

import asyncio
import time
from urllib.parse import urljoin, urlsplit

import httpx

from app.ingest.arxiv_url import ArxivId
from app.ingest.types import (
    ArxivNotFoundError,
    ArxivUnavailableError,
    NoHtmlError,
    TooLargeError,
)

BASE_URL = "https://arxiv.org"
MIN_INTERVAL_SECONDS = 3.0
TIMEOUT_SECONDS = 10.0
MAX_BYTES = 15 * 1024 * 1024
_MAX_REDIRECTS = 3
USER_AGENT = "HoverPaper/0.1 (personal study reader)"


class ArxivClient:
    """arXiv 요청의 유일한 통로. 주소는 ID로만 서버가 만든다."""

    def __init__(
        self,
        client: httpx.AsyncClient | None = None,
        min_interval: float = MIN_INTERVAL_SECONDS,
        max_bytes: int = MAX_BYTES,
    ) -> None:
        self._client = client
        self._min_interval = min_interval
        self._max_bytes = max_bytes
        self._lock = asyncio.Lock()
        self._last_request = 0.0

    async def fetch_html(self, aid: ArxivId) -> bytes:
        """HTML 판을 받는다. 없으면 NoHtmlError."""
        return await self._get(f"{BASE_URL}/html/{aid}")

    async def fetch_pdf(self, aid: ArxivId) -> bytes:
        """PDF를 받는다. PDF까지 없으면 논문 번호가 틀린 것."""
        try:
            return await self._get(f"{BASE_URL}/pdf/{aid}")
        except NoHtmlError as error:
            raise ArxivNotFoundError() from error

    async def _get(self, url: str) -> bytes:
        # 일시적인 연결 실패는 1번 더 해 본다(docs/spec/07).
        try:
            return await self._get_once(url)
        except ArxivUnavailableError:
            return await self._get_once(url)

    async def _get_once(self, url: str) -> bytes:
        # 잠금 하나로 동시 1개를 지키고, 직전 요청에서 3초가 지날 때까지 기다린다.
        async with self._lock:
            for _ in range(_MAX_REDIRECTS + 1):
                await self._wait_turn()
                status, location, body = await self._request(url)
                if status in (301, 302, 303, 307, 308) and location:
                    url = urljoin(url, location)
                    host = urlsplit(url).hostname or ""
                    if host != "arxiv.org" and not host.endswith(".arxiv.org"):
                        raise ArxivUnavailableError()
                    continue
                if status == 404:
                    raise NoHtmlError()
                if status != 200:
                    raise ArxivUnavailableError()
                return body
        raise ArxivUnavailableError()

    async def _wait_turn(self) -> None:
        delay = self._last_request + self._min_interval - time.monotonic()
        if delay > 0:
            await asyncio.sleep(delay)
        self._last_request = time.monotonic()

    async def _request(self, url: str) -> tuple[int, str | None, bytes]:
        client = self._client or httpx.AsyncClient()
        try:
            async with client.stream(
                "GET",
                url,
                headers={"User-Agent": USER_AGENT},
                timeout=TIMEOUT_SECONDS,
                follow_redirects=False,
            ) as response:
                if response.status_code != 200:
                    return response.status_code, response.headers.get("location"), b""
                chunks: list[bytes] = []
                size = 0
                async for chunk in response.aiter_bytes():
                    size += len(chunk)
                    if size > self._max_bytes:
                        raise TooLargeError("arXiv 파일이 15MB보다 커요. PDF로 올려 주세요.")
                    chunks.append(chunk)
                return 200, None, b"".join(chunks)
        except httpx.HTTPError as error:
            raise ArxivUnavailableError() from error
        finally:
            if self._client is None:
                await client.aclose()
