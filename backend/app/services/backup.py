"""SQLite를 하루 한 번 data/backups/에 복사하고 14개까지만 남긴다."""

import asyncio
import logging
from datetime import date
from pathlib import Path

from app.repo.sqlite_repo import SqliteRepository

logger = logging.getLogger(__name__)

KEEP = 14
CHECK_SECONDS = 3600


def backup_if_needed(
    repo: SqliteRepository, folder: Path, today: date, keep: int = KEEP
) -> Path | None:
    """오늘 백업이 없으면 만든다. 오래된 것부터 지운다."""
    target = folder / f"local-{today.isoformat()}.db"
    if target.exists():
        return None
    folder.mkdir(parents=True, exist_ok=True)
    repo.backup_to(target)
    for old in sorted(folder.glob("local-????-??-??.db"))[:-keep]:
        old.unlink()
    return target


async def backup_loop(repo: SqliteRepository, folder: Path) -> None:
    """서버가 켜져 있는 동안 한 시간마다 확인한다."""
    while True:
        try:
            await asyncio.to_thread(backup_if_needed, repo, folder, date.today())
        except Exception:
            logger.exception("백업 실패")
        await asyncio.sleep(CHECK_SECONDS)
