"""텍스트 PDF를 섹션 구조로. 기본은 MinerU basic, 실패하면 pypdfium2."""

import ctypes
import logging
import os
import re
import shutil
import subprocess
import sys
import tempfile
import unicodedata
from collections import Counter
from dataclasses import dataclass
from pathlib import Path

import pypdfium2 as pdfium
import pypdfium2.raw as pdfium_raw

from app.ingest.markdown_sections import split_markdown
from app.ingest.ocr import ocr_lines
from app.ingest.pdfium_lock import PDFIUM_LOCK
from app.ingest.types import BadPdfError, NoTextError, ParsedDocument

logger = logging.getLogger(__name__)

PARSERS = ("mineru", "mineru-vlm", "docling", "pypdfium2")
DEFAULT_PARSER = "mineru"  # MinerU basic
MINERU_LOCAL_HOME = Path(__file__).resolve().parents[3] / "data" / "mineru"
MINERU_TIMEOUT = 3600
_MIN_TEXT_CHARS = 20
_HYPHEN_BREAKS = {0x02, 0xAD, 0xFFFE}
_NUMBER_ONLY = re.compile(r"^(?:\d{1,2}(?:\.\d{1,2})*|[A-H](?:\.\d{1,2})+|[A-H])\.?$")
_HEADING_SHAPE = re.compile(
    r"^(?:(?:\d{1,2}(?:\.\d{1,2}){0,3}|[A-H](?:\.\d{1,2})*|I{1,3}|IV|VI{0,3}|IX|X)\.?"
    r"\s+[A-Z가-힣].{0,80}"
    r"|abstract|introduction|related work|background|conclusions?|discussion|references|"
    r"bibliography|acknowledg(?:e)?ments?|appendix(?:\s+[A-Z].{0,60})?)$",
    re.IGNORECASE,
)


# 목차 항목: "2 Pretraining 5", "A.1 Details . . . . 46"
_TOC_ENTRY = re.compile(
    r"^(?:\d{1,2}(?:\.\d{1,2})*|[A-H](?:\.\d{1,2})*)\.?\s+\D.{1,90}?[\s.]\d{1,3}$"
)


@dataclass
class _Line:
    text: str
    size: float
    bold: bool
    page: int


def _font_is_bold(textpage: object, index: int) -> bool:
    if pdfium_raw.FPDFText_GetFontWeight(textpage, index) >= 600:
        return True
    buffer = ctypes.create_string_buffer(128)
    pdfium_raw.FPDFText_GetFontInfo(textpage, index, buffer, 128, None)
    name = buffer.value.decode("utf-8", errors="ignore").lower()
    return any(mark in name for mark in ("bold", "medi", "-bd", "black", "heavy", "cmbx"))


def _page_lines(page: pdfium.PdfPage, number: int) -> list[_Line]:
    """한 쪽의 글자를 줄 단위로 모으고 글자 크기와 굵기를 함께 적는다."""
    textpage = page.get_textpage()
    raw = textpage.raw
    lines: list[_Line] = []
    chars: list[str] = []
    sizes: list[float] = []
    first_index = -1

    def flush() -> None:
        nonlocal first_index
        # BMP 밖 글자(수학 기호)는 pdfium이 서로게이트 두 개로 줘서 다시 합친다.
        joined = "".join(chars).encode("utf-16", "surrogatepass").decode("utf-16", "replace")
        text = unicodedata.normalize("NFKC", joined).strip()
        if text:
            # 작은 대문자 제목(첫 글자만 큼)도 잡도록 중앙값이 아니라 상위 10% 크기를 쓴다.
            size = sorted(sizes)[int((len(sizes) - 1) * 0.9 + 0.5)] if sizes else 0.0
            lines.append(_Line(text, round(size, 1), _font_is_bold(raw, first_index), number))
        chars.clear()
        sizes.clear()
        first_index = -1

    for index in range(textpage.count_chars()):
        code = pdfium_raw.FPDFText_GetUnicode(raw, index)
        if code in (10, 13):
            flush()
            continue
        if code in _HYPHEN_BREAKS:
            chars.append("\x02")
            flush()
            continue
        if code == 0 or (code < 32 and code != 9):
            continue
        char = chr(code)
        chars.append(char)
        if not char.isspace():
            sizes.append(pdfium_raw.FPDFText_GetFontSize(raw, index))
            if first_index < 0:
                first_index = index
    flush()
    textpage.close()
    return lines


def _read_lines(path: Path) -> tuple[list[list[_Line]], str]:
    with PDFIUM_LOCK:
        try:
            document = pdfium.PdfDocument(path)
        except pdfium.PdfiumError as error:
            raise BadPdfError() from error
        try:
            meta_title = (document.get_metadata_value("Title") or "").strip()
            pages = [_page_lines(document[i], i) for i in range(len(document))]
        finally:
            document.close()
    return pages, meta_title


def _drop_noise(pages: list[list[_Line]]) -> list[_Line]:
    """쪽 번호, 반복되는 머리글·바닥글, arXiv 도장을 뺀다."""
    edge_counts: Counter[str] = Counter()
    for lines in pages:
        for text in {ln.text for ln in lines[:2] + lines[-2:]}:
            edge_counts[text] += 1
    repeated = {text for text, count in edge_counts.items() if count >= max(3, len(pages) // 2)}
    kept: list[_Line] = []
    for lines in pages:
        for index, line in enumerate(lines):
            if line.text.isdigit() and len(line.text) <= 3 and not line.bold:
                continue
            # 반복 글은 쪽 가장자리(위·아래 두 줄)에서만 지운다. 본문 중간의 같은 줄은 남긴다.
            at_edge = index < 2 or index >= len(lines) - 2
            if at_edge and line.text in repeated:
                continue
            if re.match(r"^arXiv:\d{4}\.\d{4,5}", line.text):
                continue
            kept.append(line)
    return kept


def _merge_split_headings(lines: list[_Line]) -> list[_Line]:
    """'1' 다음 줄에 'Introduction'처럼 번호와 제목이 나뉜 것을 합친다."""
    merged: list[_Line] = []
    index = 0
    while index < len(lines):
        line = lines[index]
        following = lines[index + 1] if index + 1 < len(lines) else None
        if (
            following is not None
            and _NUMBER_ONLY.match(line.text)
            and line.bold
            and following.bold
            and len(following.text) <= 80
            and following.text[:1].isupper()
        ):
            merged.append(_Line(f"{line.text} {following.text}", following.size, True, line.page))
            index += 2
            continue
        merged.append(line)
        index += 1
    return merged


def _title(first_page: list[_Line], meta_title: str) -> str:
    candidates = [
        ln for ln in first_page[:40] if len(ln.text) > 3 and not ln.text.startswith("arXiv:")
    ]
    if not candidates:
        return meta_title
    biggest = max(ln.size for ln in candidates)
    parts: list[str] = []
    for line in candidates:
        if abs(line.size - biggest) < 0.3:
            parts.append(line.text)
        elif parts:
            break
    title = " ".join(parts).replace("\x02", "")
    return title if 3 < len(title) <= 300 else meta_title


def _contents_pages(lines: list[_Line]) -> set[int]:
    """목차 쪽: 제목 모양이면서 쪽 번호로 끝나는 줄이 4개 이상인 쪽."""
    hits: Counter[int] = Counter()
    for line in lines:
        if _TOC_ENTRY.match(line.text):
            hits[line.page] += 1
    return {page for page, count in hits.items() if count >= 4}


def _to_markdown(lines: list[_Line], title: str) -> str:
    """줄들을 제목(#)과 문단으로. 줄 끝 하이픈은 붙인다."""
    sizes: Counter[float] = Counter()
    for line in lines:
        sizes[line.size] += len(line.text)
    body_size = sizes.most_common(1)[0][0] if sizes else 10.0
    widths = sorted(len(ln.text) for ln in lines if len(ln.text) > 20)
    typical = widths[len(widths) // 2] if widths else 60

    out: list[str] = [f"# {title}"] if title else []
    paragraph: list[str] = []

    def flush() -> None:
        if paragraph:
            text = " ".join(paragraph).replace("\x02 ", "").replace("\x02", "")
            out.append(text.replace("$", "\\$"))
            paragraph.clear()

    skipping_title = bool(title)
    contents = _contents_pages(lines)
    for line in lines:
        if line.page in contents and (_TOC_ENTRY.match(line.text) or line.text == "Contents"):
            continue
        if (
            skipping_title
            and line.page == 0
            and line.text.replace("\x02", "")
            and line.text.replace("\x02", "") in title
        ):
            continue
        large = line.size >= body_size * 1.08
        is_heading = (
            len(line.text) <= 90
            and not line.text.endswith((".", ",", ";", ":"))
            and (large or line.bold)
            and (
                bool(_HEADING_SHAPE.match(line.text))
                or (line.size >= body_size * 1.18 and line.text[:1].isupper())
            )
        )
        # 굵지 않아도 정확히 'Abstract', 'References'만 있는 줄은 제목으로 본다.
        if not is_heading and line.text.lower() in ("abstract", "references"):
            is_heading = True
        if is_heading:
            flush()
            out.append(f"## {line.text.replace(chr(2), '')}")
            continue
        if re.match(r"^\[\d{1,3}\]", line.text):
            flush()
        paragraph.append(line.text)
        if len(line.text) < typical * 0.7 and line.text.endswith((".", "?", "!", ":")):
            flush()
    flush()
    return "\n\n".join(out)


def _parse_with_pypdfium2(path: Path) -> ParsedDocument:
    pages, meta_title = _read_lines(path)
    title = _title(pages[0], meta_title) if pages else meta_title
    lines = _merge_split_headings(_drop_noise(pages))
    page_texts = [" ".join(ln.text for ln in page).replace("\x02 ", "") for page in pages]
    document = split_markdown(_to_markdown(lines, title), title or path.stem, page_texts)
    document.page_count = len(pages)
    return document


def docling_markdown(path: Path) -> str:
    """Docling으로 마크다운 만들기. 수식은 LaTeX로 읽고, OCR은 끈다(M12에서만 켬)."""
    from docling.datamodel.base_models import InputFormat
    from docling.datamodel.pipeline_options import PdfPipelineOptions
    from docling.document_converter import DocumentConverter, PdfFormatOption

    options = PdfPipelineOptions()
    options.do_ocr = False
    options.do_formula_enrichment = True
    converter = DocumentConverter(
        format_options={InputFormat.PDF: PdfFormatOption(pipeline_options=options)}
    )
    # docling이 없는 환경(CI)에서는 반환 타입을 알 수 없어 str로 못박는다.
    return str(converter.convert(path).document.export_to_markdown())


def _mineru_command() -> str:
    """이 파이썬 환경에 설치된 mineru-kit 실행 파일."""
    command = shutil.which("mineru-kit", path=str(Path(sys.executable).parent))
    if command is None:
        raise FileNotFoundError("mineru-kit이 없어요: uv sync --group pdf")
    return command


def mineru_markdown(path: Path, tier: str = "basic") -> str:
    """MinerU로 전체 쪽을 마크다운으로. 문서는 밖으로 보내지 않고 사용 통계 전송은 끈다."""
    env = {**os.environ, "MINERU_TELEMETRY_DISABLED": "1"}
    # 모델을 저장소 data/ 아래에 받아 둔 경우 그곳을 쓴다(없으면 MinerU 기본 위치).
    if "MINERU_HOME" not in env and MINERU_LOCAL_HOME.is_dir():
        env["MINERU_HOME"] = str(MINERU_LOCAL_HOME)
    with tempfile.TemporaryDirectory(prefix="hoverpaper-mineru-") as folder:
        output = Path(folder) / "out.md"
        command = [
            _mineru_command(),
            "parse",
            str(path),
            "-o",
            str(output),
            "--tier",
            tier,
            "-p",
            "all",
        ]
        subprocess.run(command, env=env, check=True, capture_output=True, timeout=MINERU_TIMEOUT)
        return output.read_text(encoding="utf-8", errors="replace")


def _ocr_markdown(pages: list[list[str]]) -> str:
    """OCR 줄을 문단과 제목으로. 글자 크기를 믿기 어려워 제목은 모양으로만 고른다."""
    lengths = sorted(len(line) for page in pages for line in page)
    typical = lengths[len(lengths) // 2] if lengths else 0
    out: list[str] = []
    paragraph: list[str] = []

    def flush() -> None:
        if paragraph:
            out.append(" ".join(paragraph).replace("$", "\\$"))
            paragraph.clear()

    for page in pages:
        for line in (raw.strip() for raw in page):
            if not line:
                continue
            short = len(line) <= 90 and not line.endswith((".", ",", ";", ":"))
            if short and _HEADING_SHAPE.match(line):
                flush()
                out.append(f"## {line}")
                continue
            paragraph.append(line)
            if len(line) < typical * 0.9 and line.endswith((".", "?", "!")):
                flush()
    flush()
    return "\n\n".join(out)


def _has_text(document: ParsedDocument) -> bool:
    return sum(len(s.markdown) for s in document.sections) >= _MIN_TEXT_CHARS


def _parse_scanned(path: Path, parser: str, title: str, page_count: int) -> ParsedDocument:
    """글자 층이 없는 PDF(스캔·이미지). pypdfium2 설정은 모델을 안 올리므로 OCR도 하지 않는다."""
    if parser == "pypdfium2":
        raise NoTextError()
    if parser.startswith("mineru"):
        try:
            tier = "standard" if parser == "mineru-vlm" else "basic"
            document = split_markdown(mineru_markdown(path, tier), title)
            if _has_text(document):
                document.page_count = page_count
                return document
        except Exception:
            logger.exception("MinerU OCR 실패, RapidOCR로 대신함")
    try:
        pages = ocr_lines(path)
    except ImportError as error:
        raise NoTextError("스캔본을 읽으려면 서버에서 uv sync --group ocr 이 필요해요.") from error
    first = next((line.strip() for page in pages for line in page if line.strip()), "")
    if not title and first and not _HEADING_SHAPE.match(first) and len(first) <= 200:
        title = first
    document = split_markdown(_ocr_markdown(pages), title)
    if not _has_text(document):
        raise NoTextError()
    document.page_count = page_count
    return document


def parse_pdf(path: Path, parser: str = DEFAULT_PARSER) -> ParsedDocument:
    """PDF 한 개를 ParsedDocument로. 글자 층이 없으면 OCR, 그래도 없으면 NoTextError."""
    pages, meta_title = _read_lines(path)
    if sum(len(ln.text) for page in pages for ln in page) < _MIN_TEXT_CHARS:
        return _parse_scanned(path, parser, meta_title, len(pages))
    if parser != "pypdfium2":
        try:
            if parser == "docling":
                with PDFIUM_LOCK:  # docling도 안에서 pdfium을 부른다.
                    markdown = docling_markdown(path)
            else:
                markdown = mineru_markdown(path, "standard" if parser == "mineru-vlm" else "basic")
            title = _title(pages[0], meta_title)
            document = split_markdown(markdown, title or path.stem)
            document.page_count = len(pages)
            if document.sections:
                return document
        except Exception:
            # 설치·모델이 없거나 파서가 실패해도 읽기는 되게 pypdfium2로 내려간다.
            logger.exception("%s 파서 실패, pypdfium2로 대신함", parser)
    return _parse_with_pypdfium2(path)
