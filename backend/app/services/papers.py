"""논문 넣기와 꺼내기: arXiv 링크·PDF 업로드 → 파싱 → 저장, 원본 PDF 보관.

본문 저장 규칙은 docs/spec/24-schema.md: 로컬 모드는 항상 저장, 클라우드 모드의 arXiv 본문은
CC 라이선스일 때만 저장하고 아니면 읽을 때 다시 받는다. 클라우드 서버는 PDF 파일을 남기지 않는다.
"""

import asyncio
import hashlib
import logging
import re
import tempfile
from collections import OrderedDict
from collections.abc import Awaitable, Callable
from pathlib import Path
from typing import Protocol

from app.config import Settings
from app.ingest.arxiv_html import parse_arxiv_html
from app.ingest.arxiv_url import ArxivId, parse_arxiv_url
from app.ingest.image import image_to_pdf, is_image
from app.ingest.markdown_sections import tables_to_markdown
from app.ingest.pdf import parse_pdf
from app.ingest.types import IngestError, NoHtmlError, NoSectionsError, ParsedDocument
from app.models import AppError, NotFoundError, Paper, PaperOut, Section, SectionOut
from app.repo.base import Repository

logger = logging.getLogger(__name__)

MAX_UPLOAD_BYTES = 30 * 1024 * 1024
# 저장하지 않는 본문을 메모리에 잠깐 기억하는 편수. 섹션을 넘길 때마다 arXiv에 다시 묻지 않게.
MAX_KEPT_BODIES = 8
_OPEN_LICENSE = re.compile(
    r"https?://(?:www\.)?creativecommons\.org/(?:licenses|publicdomain)/", re.IGNORECASE
)

# 본문이 빠진 논문을 채워 주는 함수(해설·연습·준비도 서비스에 넣어 준다).
BodyLoader = Callable[[Paper], Awaitable[Paper]]


def may_store_body(app_mode: str, source_kind: str, license_url: str | None) -> bool:
    """본문을 저장해도 되는가. 올린 PDF는 올린 사람만 보므로 저장한다."""
    if app_mode == "local" or source_kind != "arxiv":
        return True
    return license_url is not None and _OPEN_LICENSE.match(license_url) is not None


async def stored_body(paper: Paper) -> Paper:
    return paper


def _sections(document: ParsedDocument) -> list[Section]:
    return [Section(heading=s.heading, markdown=s.markdown) for s in document.sections]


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
        self._bodies: OrderedDict[str, list[Section]] = OrderedDict()
        self._body_lock = asyncio.Lock()  # 같은 논문을 동시에 두 번 받지 않게.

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

    @property
    def _keeps_originals(self) -> bool:
        # 클라우드 서버에 받은 원본을 두면 다시 나눠 주는 셈이 된다.
        return self.settings.app_mode == "local"

    async def _read_pdf(self, paper_key: str, data: bytes, title: str) -> ParsedDocument:
        """PDF를 읽는다. 제목을 못 찾으면 title을 쓴다.

        로컬 모드는 원본 보기에 쓰려고 남기고(못 읽으면 새로 만든 것만 지움), 클라우드 모드는
        임시 폴더에서 읽고 바로 지운다.
        """
        if not self._keeps_originals:
            folder = self.settings.resolve(self.settings.upload_dir)
            folder.mkdir(parents=True, exist_ok=True)
            with tempfile.TemporaryDirectory(dir=folder) as temporary:
                path = Path(temporary) / "upload.pdf"
                path.write_bytes(data)
                document = await self._parse(path)
        else:
            path = self.pdf_path(paper_key)
            already_stored = path.is_file()
            self._store_pdf(paper_key, data)
            try:
                document = await self._parse(path)
            except IngestError:
                if not already_stored:
                    path.unlink(missing_ok=True)
                raise
        if document.title in ("", path.stem):
            document.title = title
        return document

    async def _read_arxiv(self, aid: ArxivId, paper_key: str) -> tuple[ParsedDocument, bool]:
        """HTML 판을 먼저 쓰고, 없거나 본문 섹션이 0개면 PDF로. (문서, PDF로 읽었는가)."""
        try:
            return parse_arxiv_html(await self.arxiv.fetch_html(aid)), False
        except (NoHtmlError, NoSectionsError) as error:
            logger.info("%s: %s PDF로 읽어요", aid, error.code)
        pdf = await self.arxiv.fetch_pdf(aid)
        return await self._read_pdf(paper_key, pdf, f"arXiv {aid}"), True

    async def add_from_arxiv(self, user_id: str, url: str) -> Paper:
        try:
            aid = parse_arxiv_url(url)
        except ValueError as error:
            raise BadUrlError(str(error)) from error
        paper_key = f"arxiv:{aid}"
        existing = self.repo.link_existing(user_id, paper_key)
        if existing is not None:
            return await self.with_body(existing)

        document, from_pdf = await self._read_arxiv(aid, paper_key)
        if not from_pdf and self._keeps_originals:
            # 원본 보기용 PDF. 못 받아도 읽기에는 지장이 없다.
            try:
                self._store_pdf(paper_key, await self.arxiv.fetch_pdf(aid))
            except IngestError as error:
                logger.warning("%s PDF 원본을 받지 못함: %s", aid, error.code)

        paper = self.repo.upsert_paper(
            user_id,
            document,
            paper_key=paper_key,
            source_kind="arxiv",
            source_ref=str(aid),
            private=False,
            store_sections=may_store_body(self.settings.app_mode, "arxiv", document.license_url),
        )
        if paper.sections is None:  # 저장하지 않은 본문은 방금 읽은 것을 기억한다.
            self._remember(paper_key, _sections(document))
        return await self.with_body(paper)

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
            if self._keeps_originals:
                self._store_pdf(paper_key, data)
            return existing
        name = Path(filename or "업로드.pdf").name
        document = await self._read_pdf(paper_key, data, Path(name).stem[:300])
        return self.repo.upsert_paper(
            user_id,
            document,
            paper_key=paper_key,
            source_kind="pdf",
            source_ref=name[:200],
            private=True,
            store_sections=True,
        )

    def _remember(self, paper_key: str, sections: list[Section]) -> None:
        self._bodies[paper_key] = sections
        self._bodies.move_to_end(paper_key)
        while len(self._bodies) > MAX_KEPT_BODIES:
            self._bodies.popitem(last=False)

    async def with_body(self, paper: Paper) -> Paper:
        """저장하지 않은 본문(클라우드의 CC 아닌 arXiv)은 arXiv에서 다시 받아 채운다."""
        if paper.sections is not None or paper.source_kind != "arxiv":
            return paper
        try:
            aid = parse_arxiv_url(paper.source_ref)
        except ValueError:  # 손댄 가져오기 파일 등. 본문 없는 논문으로 둔다.
            return paper
        async with self._body_lock:
            sections = self._bodies.get(paper.paper_key)
            if sections is None:
                document, _ = await self._read_arxiv(aid, paper.paper_key)
                sections = _sections(document)
                if may_store_body(self.settings.app_mode, "arxiv", document.license_url):
                    self.repo.set_sections(paper.id, sections)
            self._remember(paper.paper_key, sections)
        headings = [s.heading for s in sections]
        return paper.model_copy(update={"sections": sections, "section_headings": headings})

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
                SectionOut(
                    idx=i,
                    heading=s.heading,
                    # 예전에 읽어 둔 논문에는 HTML 표가 남아 있어 화면에 안 그려진다.
                    markdown=tables_to_markdown(s.markdown).strip(),
                    analyzed=i in analyzed,
                )
                for i, s in enumerate(paper.sections or [])
            ],
            references=paper.reference_items,
            has_file=self.pdf_path(paper.paper_key).is_file(),
        )
