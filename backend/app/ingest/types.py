"""파서들이 함께 쓰는 결과 타입과 오류. 어떤 입력이든 이 모양으로 맞춘다."""

from dataclasses import dataclass, field


@dataclass
class ParsedSection:
    """섹션 하나. markdown에는 수식($...$, $$...$$)과 표가 그대로 들어 있다."""

    heading: str
    markdown: str


@dataclass
class ParsedDocument:
    """논문(또는 일반 문서) 하나의 내부 구조."""

    title: str
    authors: list[str]
    sections: list[ParsedSection]
    references: list[str] = field(default_factory=list)  # [n]번 항목은 n-1 위치
    license_url: str | None = None
    page_count: int | None = None


class IngestError(Exception):
    """입력 처리 실패의 공통 부모. code는 API 에러 코드, message는 사용자 문구."""

    code = "INGEST_FAILED"
    message = "논문을 읽지 못했어요."

    def __init__(self, message: str | None = None) -> None:
        super().__init__(message or self.message)
        if message:
            self.message = message


class NoHtmlError(IngestError):
    code = "ARXIV_NO_HTML"
    message = "이 논문은 arXiv HTML 판이 없어요. PDF로 올려 주세요."


class ArxivNotFoundError(IngestError):
    code = "ARXIV_NOT_FOUND"
    message = "arXiv에서 이 번호의 논문을 찾지 못했어요."


class ArxivUnavailableError(IngestError):
    code = "ARXIV_UNAVAILABLE"
    message = "arXiv에 연결하지 못했어요. 잠시 뒤 다시 해 주세요."


class TooLargeError(IngestError):
    code = "TOO_LARGE"
    message = "파일이 너무 커요."


class NoTextError(IngestError):
    code = "PDF_NO_TEXT"
    message = "글자가 없는 PDF(스캔본)예요. OCR 가져오기를 써 주세요."


class BadPdfError(IngestError):
    code = "PDF_BROKEN"
    message = "PDF를 열 수 없어요. 파일이 깨졌거나 암호가 걸려 있어요."


class NoSectionsError(IngestError):
    code = "NO_SECTIONS"
    message = "본문을 섹션으로 나누지 못했어요."
