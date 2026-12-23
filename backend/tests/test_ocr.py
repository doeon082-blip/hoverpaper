"""스캔 PDF·이미지: 빠른 테스트는 OCR 엔진을 가짜로 바꾸고, 진짜 엔진은 -m slow."""

import io
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from PIL import Image, ImageDraw, ImageFont

from app.config import Settings
from app.ingest import pdf
from app.ingest.image import image_to_pdf, is_image
from app.ingest.types import BadImageError, ImageTooLargeError, NoTextError
from tests.pdf_factory import scan_pdf

MARKDOWN = (
    "# A Scanned Study\n\n## Abstract\n\nWe freeze the original weights."
    "\n\n## 1 Method\n\nWe add two matrices."
)
LINES = [
    [
        "A Scanned Study",
        "Abstract",
        "We freeze the original weights.",
        "1 Method",
        "We add them.",
    ]
]


def picture(format: str = "PNG", mode: str = "RGB") -> bytes:
    image = Image.new(mode, (800, 1000), "white" if mode == "RGB" else (0, 0, 0, 0))
    draw = ImageDraw.Draw(image)
    text = ["A Scanned Study of Widgets", "", "Abstract", "We freeze the original weights."]
    for number, line in enumerate(text):
        draw.text((60, 80 + number * 70), line, fill="black", font=ImageFont.load_default(size=36))
    out = io.BytesIO()
    image.save(out, format)
    return out.getvalue()


def _scan(tmp_path: Path) -> Path:
    path = tmp_path / "scan.pdf"
    path.write_bytes(scan_pdf())
    return path


def test_scanned_pdf_uses_the_default_parser_first(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(pdf, "mineru_markdown", lambda path, tier="basic": MARKDOWN)
    monkeypatch.setattr(pdf, "ocr_lines", lambda path: pytest.fail("RapidOCR까지 갈 필요 없음"))
    document = pdf.parse_pdf(_scan(tmp_path), "mineru")
    assert [s.heading for s in document.sections] == ["Abstract", "1 Method"]
    assert document.page_count == 1


def test_scanned_pdf_falls_back_to_rapidocr(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    def boom(path: Path, tier: str = "basic") -> str:
        raise RuntimeError("no model")

    monkeypatch.setattr(pdf, "mineru_markdown", boom)
    monkeypatch.setattr(pdf, "ocr_lines", lambda path: LINES)
    document = pdf.parse_pdf(_scan(tmp_path), "mineru")
    assert document.title == "A Scanned Study"
    assert [s.heading for s in document.sections][-2:] == ["Abstract", "1 Method"]
    assert "original weights" in document.sections[-2].markdown


def test_scanned_pdf_with_nothing_readable(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(pdf, "mineru_markdown", lambda path, tier="basic": "")
    monkeypatch.setattr(pdf, "ocr_lines", lambda path: [[]])
    with pytest.raises(NoTextError):
        pdf.parse_pdf(_scan(tmp_path), "mineru")


@pytest.mark.parametrize(("format", "mode"), [("PNG", "RGBA"), ("JPEG", "RGB"), ("WEBP", "RGB")])
def test_images_become_one_white_page(format: str, mode: str) -> None:
    data = picture(format, mode)
    assert is_image(data)
    assert image_to_pdf(data).startswith(b"%PDF-")


def test_bad_and_huge_images(monkeypatch: pytest.MonkeyPatch) -> None:
    with pytest.raises(BadImageError):
        image_to_pdf(b"\x89PNG\r\n\x1a\nnot really")
    monkeypatch.setattr("app.ingest.image.MAX_PIXELS", 100)
    with pytest.raises(ImageTooLargeError):
        image_to_pdf(picture())


def test_upload_an_image(
    client: TestClient, settings: Settings, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(pdf, "mineru_markdown", lambda path, tier="basic": MARKDOWN)
    settings.pdf_parser = "mineru"
    data = picture()
    files = {"file": ("capture.png", data, "image/png")}
    paper = client.post("/papers/upload", files=files).json()
    assert paper["title"] == "A Scanned Study"
    assert paper["has_file"] and paper["source_ref"] == "capture.png"
    stored = client.get(f"/papers/{paper['id']}/file")
    assert stored.content.startswith(b"%PDF-")
    # 같은 그림을 다시 올리면 같은 논문이 바로 열린다.
    assert client.post("/papers/upload", files=files).json()["id"] == paper["id"]


@pytest.mark.slow
def test_real_ocr_reads_text_out_of_an_image_pdf(tmp_path: Path) -> None:
    path = tmp_path / "picture.pdf"
    path.write_bytes(image_to_pdf(picture()))
    lines = [line for page in pdf.ocr_lines(path) for line in page]
    assert "We freeze the original weights." in lines
    document = pdf.parse_pdf(path, "docling")  # MinerU 모델 없이 RapidOCR로 가는 길
    assert any("original weights" in s.markdown for s in document.sections)
