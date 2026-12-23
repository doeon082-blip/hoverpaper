"""MinerU를 못 쓸 때의 OCR: 쪽을 그림으로 만들어 RapidOCR(패키지에 든 모델)로 줄을 읽는다."""

from pathlib import Path

import pypdfium2 as pdfium

from app.ingest.pdfium_lock import PDFIUM_LOCK

_SCALE = 2.5  # 72dpi × 2.5 = 180dpi


def ocr_lines(path: Path) -> list[list[str]]:
    """쪽마다 위에서 아래로 읽은 줄들. rapidocr이 없으면 ImportError."""
    from rapidocr import RapidOCR

    engine = RapidOCR()
    pages: list[list[str]] = []
    with PDFIUM_LOCK:
        document = pdfium.PdfDocument(path)
        count = len(document)
    try:
        for index in range(count):
            # 그림은 복사해 두고 쪽·비트맵은 잠금 안에서 닫는다. 글자 읽기는 잠금 밖에서.
            with PDFIUM_LOCK:
                page = document[index]
                bitmap = page.render(scale=_SCALE)
                image = bitmap.to_numpy().copy()
                bitmap.close()
                page.close()
            result = engine(image)
            texts = getattr(result, "txts", None) or ()  # 반환 타입이 여러 갈래라 속성으로 읽는다.
            pages.append([str(text) for text in texts])
    finally:
        with PDFIUM_LOCK:
            document.close()
    return pages
