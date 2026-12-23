"""다른 앱에서 필기한 PDF의 주석을 내 표시로 옮긴다."""

import json
import uuid
from pathlib import Path

from app.ingest.pdf_annots import page_count, read_marks
from app.models import AppError, ImportResult, SyncChange
from app.repo.base import Repository
from app.services.papers import MAX_UPLOAD_BYTES, NotPdfError, UploadTooLargeError
from app.sync import service as sync_service
from app.sync.clock import Clock


class PageMismatchError(AppError):
    status = 422
    code = "PDF_MISMATCH"


def import_marks(
    repo: Repository,
    clock: Clock,
    user_id: str,
    paper_id: str,
    data: bytes,
    stored: Path,
) -> ImportResult:
    """stored는 이 논문의 원본 PDF. 쪽 수가 다르면 다른 문서라 옮기지 않는다."""
    if len(data) > MAX_UPLOAD_BYTES:
        raise UploadTooLargeError("PDF는 30MB까지 올릴 수 있어요.")
    if not data.startswith(b"%PDF-"):
        raise NotPdfError("PDF 파일만 올릴 수 있어요.")
    marks, pages = read_marks(data)
    if stored.is_file() and page_count(stored) != pages:
        raise PageMismatchError("이 논문과 쪽 수가 달라요. 같은 문서의 PDF인지 확인해 주세요.")

    imported = 0
    for mark in marks:
        # 같은 주석은 같은 번호가 되어 다시 가져와도 늘지 않는다.
        key = json.dumps([user_id, paper_id, mark.page, mark.kind, mark.geometry])
        row_id = str(uuid.uuid5(uuid.NAMESPACE_URL, key))
        existing = repo.get_row(user_id, "annotations", {"id": row_id})
        if existing is not None:
            if existing.get("deleted_at") is None:
                continue
            clock.receive(str(existing["updated_at"]))  # 지운 것은 다시 가져오면 살아난다.
        row = {
            "id": row_id,
            "paper_id": paper_id,
            "page": mark.page,
            "kind": mark.kind,
            "color": mark.color,
            "quote": mark.quote,
            "geometry": mark.geometry,
            "source": "import",
            "updated_at": clock.now(),
            "device_id": clock.device_id,
        }
        changed, _ = sync_service.apply_change(
            repo, user_id, SyncChange(table="annotations", row=row)
        )
        imported += changed
    return ImportResult(found=len(marks), imported=imported)
