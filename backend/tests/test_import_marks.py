"""다른 앱 주석 가져오기: pypdf로 만든 주석 PDF를 읽어 내 표시가 되는지."""

import io

import pypdfium2 as pdfium
import pytest
from fastapi.testclient import TestClient
from pypdf import PdfReader, PdfWriter
from pypdf.annotations import Highlight
from pypdf.generic import ArrayObject, DictionaryObject, FloatObject, NameObject

from app.ingest.pdf_annots import _color, read_marks
from tests.pdf_factory import paper_pdf

PHRASE = "original weights"


def _numbers(*values: float) -> ArrayObject:
    return ArrayObject(FloatObject(v) for v in values)


def _phrase_box(data: bytes) -> tuple[float, float, float, float]:
    """첫 쪽에서 낱말이 놓인 자리(PDF 좌표)."""
    textpage = pdfium.PdfDocument(data)[0].get_textpage()
    found = textpage.search(PHRASE).get_next()
    assert found is not None
    textpage.count_rects(*found)
    return textpage.get_rect(0)


def annotated(data: bytes, rotate: int = 0) -> bytes:
    """초록 형광펜 1개와 빨간 펜 획 1개를 더한 사본."""
    left, bottom, right, top = _phrase_box(data)
    writer = PdfWriter(clone_from=io.BytesIO(data))
    quad = _numbers(left, top, right, top, left, bottom, right, bottom)
    writer.add_annotation(
        0, Highlight(rect=(left, bottom, right, top), quad_points=quad, highlight_color="00ff00")
    )
    ink = DictionaryObject(
        {
            NameObject("/Type"): NameObject("/Annot"),
            NameObject("/Subtype"): NameObject("/Ink"),
            NameObject("/Rect"): _numbers(50, 50, 150, 150),
            NameObject("/InkList"): ArrayObject([_numbers(50, 50, 100, 150, 150, 50)]),
            NameObject("/C"): _numbers(1, 0, 0),
        }
    )
    writer.add_annotation(0, ink)
    if rotate:
        writer.pages[0].rotate(rotate)
    out = io.BytesIO()
    writer.write(out)
    return out.getvalue()


def test_reads_highlight_text_color_and_ink() -> None:
    data = annotated(paper_pdf())
    page = PdfReader(io.BytesIO(data)).pages[0]
    width, height = float(page.cropbox.width), float(page.cropbox.height)
    (highlight, ink), pages = read_marks(data)
    assert pages == 2
    assert (highlight.kind, highlight.color) == ("highlight", "green")
    assert highlight.quote == PHRASE
    left, _, _, top = _phrase_box(paper_pdf())
    assert abs(highlight.geometry[0][0] - left / width) < 0.001
    assert abs(highlight.geometry[0][1] - (1 - top / height)) < 0.001
    assert (ink.kind, ink.color, ink.quote) == ("ink", "red", None)
    assert ink.geometry[0] == [round(50 / width, 5), round(1 - 50 / height, 5), 0.5]
    assert len(ink.geometry) == 3


def test_rotated_page_uses_what_the_reader_sees() -> None:
    plain, _ = read_marks(annotated(paper_pdf()))
    turned, _ = read_marks(annotated(paper_pdf(), rotate=90))
    u, v, _ = plain[1].geometry[0]
    assert turned[1].geometry[0][:2] == [round(1 - v, 5), round(u, 5)]


def _upload(client: TestClient, data: bytes) -> str:
    files = {"file": ("w.pdf", data, "application/pdf")}
    return str(client.post("/papers/upload", files=files).json()["id"])


def _import(client: TestClient, paper: str, data: bytes):  # type: ignore[no-untyped-def]
    files = {"file": ("noted.pdf", data, "application/pdf")}
    return client.post(f"/papers/{paper}/import-annotations", files=files)


def test_import_becomes_my_marks_once(client: TestClient) -> None:
    paper = _upload(client, paper_pdf())
    data = annotated(paper_pdf())
    assert _import(client, paper, data).json() == {"found": 2, "imported": 2}
    assert _import(client, paper, data).json() == {"found": 2, "imported": 0}
    rows = [c["row"] for c in client.get("/sync/pull").json()["changes"]]
    marks = [r for r in rows if r.get("source") == "import"]
    assert sorted(r["kind"] for r in marks) == ["highlight", "ink"]
    hits = client.get("/search", params={"q": PHRASE}).json()
    assert any(hit["kind"] == "highlight" for hit in hits)

    # 지운 표시는 다시 가져오면 돌아온다.
    gone = {**marks[0], "deleted_at": marks[0]["updated_at"]}
    gone["updated_at"] = f"{int(gone['updated_at'][:13]) + 1:013d}-0000-laptop"
    push = {"device_id": "laptop", "changes": [{"table": "annotations", "row": gone}]}
    assert client.post("/sync/push", json=push).json()["applied"] == 1
    assert _import(client, paper, data).json() == {"found": 2, "imported": 1}


def test_import_rejects_wrong_files(client: TestClient) -> None:
    paper = _upload(client, paper_pdf())
    assert _import(client, paper, paper_pdf()).json() == {"found": 0, "imported": 0}
    longer = _import(client, paper, annotated(paper_pdf(1)))
    assert (longer.status_code, longer.json()["detail"]["code"]) == (422, "PDF_MISMATCH")
    assert _import(client, paper, b"hello").status_code == 415
    assert _import(client, paper, b"%PDF-1.7 broken").status_code == 422
    assert _import(client, "no-such-paper", paper_pdf()).status_code == 404


@pytest.mark.parametrize(
    ("rgb", "name"),
    [
        ((1, 0.6, 0), "orange"),
        ((1, 0, 0), "red"),
        ((0.7, 0.4, 1), "purple"),
        ((1, 0.4, 0.7), "pink"),
        ((1, 1, 0), "yellow"),
        ((0.6, 0.6, 0.6), "gray"),
        ((0, 0, 0), "yellow"),  # 검정은 기본색
    ],
)
def test_pdf_colors_become_the_nearest_app_color(rgb: tuple[float, ...], name: str) -> None:
    assert _color(list(rgb), "yellow") == name

