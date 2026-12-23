"""하루 LLM 호출 상한."""

from datetime import datetime

from app.models import DailyLimitError
from app.repo.base import Repository


def count_call(repo: Repository, user_id: str, limit: int) -> None:
    """호출 직전에 부른다. 상한에 닿았으면 DailyLimitError."""
    day = datetime.now().astimezone().date().isoformat()  # 사용자가 있는 곳의 날짜
    if repo.get_usage(user_id, day) >= limit:
        raise DailyLimitError(f"오늘 분석 {limit}번을 다 썼어요. 내일 다시 해 주세요.")
    repo.incr_usage(user_id, day)
