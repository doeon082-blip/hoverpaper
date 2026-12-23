"""하이브리드 논리 시계. "밀리초-카운터-기기" 문자열은 글자 순서가 곧 시간 순서다.

frontend/src/sync/clock.ts와 같은 규칙을 쓴다. 기기 시계가 틀려도, 남의 변경을 받은 뒤의
내 수정은 항상 그보다 뒤 번호가 된다.
"""

import re
import time
from collections.abc import Callable

# 13자리 밀리초, 4자리 카운터, 기기 id
TIMESTAMP = re.compile(r"^(\d{13})-(\d{4})-([A-Za-z0-9_.-]{1,80})$")
MAX_COUNTER = 9999


def _now_ms() -> int:
    return time.time_ns() // 1_000_000


class Clock:
    def __init__(self, device_id: str, now_ms: Callable[[], int] = _now_ms) -> None:
        self.device_id = re.sub(r"[^A-Za-z0-9_.-]", "_", device_id)[:80] or "unknown"
        self._now_ms = now_ms
        self._ms = 0
        self._counter = 0

    def _advance(self, ms: int, counter: int) -> None:
        if counter > MAX_COUNTER:
            ms, counter = ms + 1, 0
        self._ms, self._counter = ms, counter

    def now(self) -> str:
        """이번 수정에 붙일 시각. 부를 때마다 커진다."""
        physical = self._now_ms()
        if physical > self._ms:
            self._advance(physical, 0)
        else:
            self._advance(self._ms, self._counter + 1)
        return f"{self._ms:013d}-{self._counter:04d}-{self.device_id}"

    def receive(self, remote: str) -> None:
        """받은 시각보다 내 시계를 뒤로 보내지 않는다."""
        match = TIMESTAMP.match(remote)
        if match is None:
            return
        ms, counter = int(match.group(1)), int(match.group(2))
        if (ms, counter) > (self._ms, self._counter):
            self._ms, self._counter = ms, counter
