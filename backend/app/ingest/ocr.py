"""MinerU를 못 쓸 때의 OCR: 쪽을 그림으로 만들어 RapidOCR(패키지에 든 모델)로 줄을 읽는다."""

from pathlib import Path

import pypdfium2 as pdfium

_SCALE = 2.5  # 72dpi × 2.5 = 180dpi


def ocr_lines(path: Path) -> list[list[str]]:
    """쪽마다 위에서 아래로 읽은 줄들. rapidocr이 없으면 ImportError."""
    from rapidocr import RapidOCR

    engine = RapidOCR()
    pages: list[list[str]] = []
    document = pdfium.PdfDocument(path)
    try:
        for index in range(len(document)):
            result = engine(document[index].render(scale=_SCALE).to_numpy())
            texts = getattr(result, "txts", None) or ()  # 반환 타입이 여러 갈래라 속성으로 읽는다.
            pages.append([str(text) for text in texts])
    finally:
        document.close()
    return pages
