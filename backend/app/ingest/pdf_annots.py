"""다른 앱에서 PDF에 남긴 하이라이트·밑줄·펜 주석 읽기(pypdf).

좌표는 화면(pdf.js)과 같게 바꾼다: 보이는 페이지의 왼쪽 위가 (0,0), 오른쪽 아래가 (1,1).
필기를 페이지 그림에 합쳐서 내보낸 PDF는 주석이 없어 읽을 수 없다.
"""

import colorsys
import io
import math
from collections.abc import Callable
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Literal

import pypdfium2 as pdfium
from pypdf import PageObject, PdfReader

from app.ingest.pdfium_lock import PDFIUM_LOCK
from app.ingest.types import BadPdfError

MAX_MARKS = 2000
MAX_POINTS = 2000  # 획 하나의 점. 넘으면 고르게 솎는다.
_HUES = {
    "yellow": 48,
    "orange": 30,
    "red": 0,
    "pink": 330,
    "purple": 265,
    "blue": 213,
    "green": 142,
}
_Place = Callable[[float, float], tuple[float, float]]


@dataclass
class ImportedMark:
    page: int
    kind: Literal["highlight", "ink"]
    color: str
    quote: str | None
    geometry: list[list[float]]


def page_count(path: Path) -> int:
    with PDFIUM_LOCK:
        document = pdfium.PdfDocument(path)
        try:
            return len(document)
        finally:
            document.close()


def _color(value: Any, default: str) -> str:
    """PDF 색을 앱의 색 중 색상이 가장 가까운 것으로. 검정·흰색은 기본색."""
    try:
        parts = [float(x) for x in value]
    except TypeError, ValueError:
        return default
    if len(parts) == 4:  # CMYK
        parts = [1 - min(1.0, x + parts[3]) for x in parts[:3]]
    if len(parts) != 3:
        return default
    hue, lightness, saturation = colorsys.rgb_to_hls(*parts)
    if saturation < 0.25:  # 무채색: 중간 밝기만 회색으로 본다.
        return "gray" if 0.35 <= lightness <= 0.85 else default
    if lightness < 0.08:
        return default
    degrees = hue * 360
    return min(
        _HUES, key=lambda name: min(abs(degrees - _HUES[name]), 360 - abs(degrees - _HUES[name]))
    )


def _placer(page: PageObject) -> _Place:
    box = page.cropbox
    left, top = float(box.left), float(box.top)
    width, height = float(box.right) - left, top - float(box.bottom)
    rotation = page.rotation % 360

    def place(x: float, y: float) -> tuple[float, float]:
        u, v = (x - left) / width, (top - y) / height
        if rotation == 90:
            u, v = 1 - v, u
        elif rotation == 180:
            u, v = 1 - u, 1 - v
        elif rotation == 270:
            u, v = v, 1 - u
        return round(min(1.0, max(0.0, u)), 5), round(min(1.0, max(0.0, v)), 5)

    return place


def _boxes(annot: Any) -> list[tuple[float, float, float, float]]:
    """하이라이트가 덮는 상자들(PDF 좌표). QuadPoints가 없으면 Rect 하나."""
    quads = [float(n) for n in annot.get("/QuadPoints", [])]
    boxes = []
    for start in range(0, len(quads) - 7, 8):
        xs, ys = quads[start : start + 8 : 2], quads[start + 1 : start + 8 : 2]
        boxes.append((min(xs), min(ys), max(xs), max(ys)))
    if not boxes and "/Rect" in annot:
        x0, y0, x1, y1 = (float(n) for n in annot["/Rect"])
        boxes.append((min(x0, x1), min(y0, y1), max(x0, x1), max(y0, y1)))
    return boxes


def _quote(textpage: Any, boxes: list[tuple[float, float, float, float]]) -> str | None:
    found = []
    for x0, y0, x1, y1 in boxes:
        margin = (y1 - y0) * 0.2  # 위아래 줄의 글자가 딸려 오지 않게 좁혀 읽는다.
        text = textpage.get_text_bounded(x0, y0 + margin, x1, y1 - margin)
        found.append(" ".join(text.replace("\x02", "").split()))
    return " ".join(t for t in found if t)[:5000] or None


def _strokes(annot: Any, place: _Place) -> list[list[list[float]]]:
    strokes = []
    for stroke in annot.get("/InkList", []):
        numbers = [float(n) for n in stroke.get_object()]
        points = [place(numbers[i], numbers[i + 1]) for i in range(0, len(numbers) - 1, 2)]
        step = math.ceil(len(points) / MAX_POINTS) or 1
        if points:
            strokes.append([[u, v, 0.5] for u, v in points[::step]])
    return strokes


def _page_marks(index: int, page: PageObject, textpage: Any) -> list[ImportedMark]:
    place = _placer(page)
    marks: list[ImportedMark] = []
    for reference in page.annotations or []:
        annot = reference.get_object()
        subtype = annot.get("/Subtype")
        if subtype in ("/Highlight", "/Underline"):
            boxes = _boxes(annot)
            rects = []
            for x0, y0, x1, y1 in boxes:
                (u0, v0), (u1, v1) = place(x0, y0), place(x1, y1)
                rects.append([min(u0, u1), min(v0, v1), max(u0, u1), max(v0, v1)])
            if rects:
                color = _color(annot.get("/C"), "yellow")
                quote = _quote(textpage, boxes)
                marks.append(ImportedMark(index, "highlight", color, quote, rects))
        elif subtype == "/Ink":
            color = _color(annot.get("/C"), "blue")
            for points in _strokes(annot, place):
                marks.append(ImportedMark(index, "ink", color, None, points))
    return marks


def read_marks(data: bytes) -> tuple[list[ImportedMark], int]:
    """(주석들, 쪽 수). 깨졌거나 암호가 걸린 파일은 BadPdfError."""
    marks: list[ImportedMark] = []
    try:
        reader = PdfReader(io.BytesIO(data))
        with PDFIUM_LOCK:
            document = pdfium.PdfDocument(data)
            try:
                for index, page in enumerate(reader.pages):
                    if page.annotations:
                        marks.extend(_page_marks(index, page, document[index].get_textpage()))
                    if len(marks) >= MAX_MARKS:
                        break
            finally:
                document.close()
        return marks[:MAX_MARKS], len(reader.pages)
    except Exception as error:  # 깨진 파일에서 라이브러리가 내는 오류는 종류가 많다.
        raise BadPdfError() from error
