"""논문 넣기와 꺼내기: arXiv 링크·PDF 업로드 → 파싱 → 저장, 원본 PDF 보관."""

import asyncio
import hashlib
import logging
from pathlib import Path
from typing import Protocol

from app.config import Settings
from app.ingest.arxiv_html import parse_arxiv_html
from app.ingest.arxiv_url import ArxivId, parse_arxiv_url
from app.ingest.image import image_to_pdf, is_image
from app.ingest.pdf import parse_pdf
from app.ingest.types import IngestError, NoHtmlError, NoSectionsError, ParsedDocument
from app.models import AppError, NotFoundError, Paper, PaperOut, SectionOut
from app.repo.base import Repository

logger = logging.getLogger(__name__)

MAX_UPLOAD_BYTES = 30 * 1024 * 1024


class BadUrlError(AppError):
    status = 400
    code = "BAD_URL"


class NotPdfError(AppError):
    status = 415
    code = "NOT_PDF"


class UploadTooLargeError(AppError):
    status = 413
    code = "TOO_LARGE"


class ArxivSource(Protocol):
    """ArxivClient 모양(테스트에서 가짜로 바꿀 수 있게)."""

    async def fetch_html(self, aid: ArxivId) -> bytes: ...

    async def fetch_pdf(self, aid: ArxivId) -> bytes: ...


class PaperService:
    def __init__(self, repo: Repository, arxiv: ArxivSource, settings: Settings) -> None:
        self.repo = repo
        self.arxiv = arxiv
        self.settings = settings
        # MinerU는 메모리를 크게 써서 한 번에 한 편만 읽는다.
        self._parse_lock = asyncio.Lock()

    def pdf_path(self, paper_key: str) -> Path:
        """원본 PDF 위치. 사용자가 준 이름은 경로에 쓰지 않는다."""
        return self.settings.papers_path / f"{hashlib.sha256(paper_key.encode()).hexdigest()}.pdf"

    def _store_pdf(self, paper_key: str, data: bytes) -> Path:
        path = self.pdf_path(paper_key)
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(data)
        return path

    async def _parse(self, path: Path) -> ParsedDocument:
        # 파싱은 수십 초까지 걸려서 다른 요청이 멈추지 않게 별도 스레드에서 돈다.
        async with self._parse_lock:
            return await asyncio.to_thread(parse_pdf, path, self.settings.pdf_parser)

    async def add_from_arxiv(self, user_id: str, url: str) -> Paper:
        """HTML 판을 먼저 쓰고, 없거나 본문 섹션이 0개면 PDF로 읽는다."""
        try:
            aid = parse_arxiv_url(url)
        except ValueError as error:
            raise BadUrlError(str(error)) from error
        paper_key = f"arxiv:{aid}"
        existing = self.repo.link_existing(user_id, paper_key)
        if existing is not None:
            return existing

        document: ParsedDocument | None = None
        try:
            document = parse_arxiv_html(await self.arxiv.fetch_html(aid))
        except (NoHtmlError, NoSectionsError) as error:
            logger.info("%s: %s PDF로 읽어요", aid, error.code)

        if document is None:
            path = self._store_pdf(paper_key, await self.arxiv.fetch_pdf(aid))
            document = await self._parse(path)
            if document.title in ("", path.stem):
                document.title = f"arXiv {aid}"
        else:
            # 원본 보기용 PDF. 못 받아도 읽기에는 지장이 없다.
            try:
                self._store_pdf(paper_key, await self.arxiv.fetch_pdf(aid))
            except IngestError as error:
                logger.warning("%s PDF 원본을 받지 못함: %s", aid, error.code)

        return self.repo.upsert_paper(
            user_id,
            document,
            paper_key=paper_key,
            source_kind="arxiv",
            source_ref=str(aid),
            private=False,
            store_sections=True,
        )

    async def add_upload(self, user_id: str, filename: str, data: bytes) -> Paper:
        """올린 PDF·이미지는 올린 사람만 볼 수 있게 저장한다. 이미지는 1쪽 PDF로 바꾼다."""
        if len(data) > MAX_UPLOAD_BYTES:
            raise UploadTooLargeError("파일은 30MB까지 올릴 수 있어요.")
        # 확장자나 브라우저가 말한 형식은 믿지 않고 첫 바이트로 가른다.
        paper_key = f"pdf:{hashlib.sha256(data).hexdigest()}"
        if is_image(data):
            data = await asyncio.to_thread(image_to_pdf, data)
        elif not data.startswith(b"%PDF-"):
            raise NotPdfError("PDF나 이미지(PNG·JPG·WEBP)만 올릴 수 있어요.")
        # 같은 파일을 다시 열면(파인더 더블클릭 등) 기다리지 않고 바로 연다.
        existing = self.repo.link_existing(user_id, paper_key, private=True)
        if existing is not None:
            self._store_pdf(paper_key, data)
            return existing
        path = self.pdf_path(paper_key)
        already_stored = path.is_file()
        self._store_pdf(paper_key, data)
        try:
            document = await self._parse(path)
        except IngestError:
            if not already_stored:
                path.unlink(missing_ok=True)
            raise
        name = Path(filename or "업로드.pdf").name
        if document.title in ("", path.stem):
            document.title = Path(name).stem[:300]
        return self.repo.upsert_paper(
            user_id,
            document,
            paper_key=paper_key,
            source_kind="pdf",
            source_ref=name[:200],
            private=True,
            store_sections=True,
        )

    def get(self, user_id: str, paper_id: str) -> Paper:
        paper = self.repo.get_paper(user_id, paper_id)
        if paper is None:
            # 남의 논문도 '없음'으로 답해 있는지조차 알려주지 않는다.
            raise NotFoundError("논문을 찾을 수 없어요.")
        return paper

    def remove(self, user_id: str, paper_id: str) -> None:
        if not self.repo.unlink_paper(user_id, paper_id):
            raise NotFoundError("논문을 찾을 수 없어요.")

    def file_for(self, user_id: str, paper_id: str) -> Path:
        path = self.pdf_path(self.get(user_id, paper_id).paper_key)
        if not path.is_file():
            raise NotFoundError("원본 PDF가 없어요.")
        return path

    def to_out(self, paper: Paper) -> PaperOut:
        analyzed = {record.section_idx for record in self.repo.paper_analyses(paper.id)}
        return PaperOut(
            id=paper.id,
            source_kind=paper.source_kind,
            source_ref=paper.source_ref,
            title=paper.title,
            authors=paper.authors,
            license_url=paper.license_url,
            sections=[
                SectionOut(idx=i, heading=s.heading, markdown=s.markdown, analyzed=i in analyzed)
                for i, s in enumerate(paper.sections or [])
            ],
            references=paper.reference_items,
            has_file=self.pdf_path(paper.paper_key).is_file(),
        )
