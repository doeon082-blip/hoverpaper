"""테스트용 PDF를 fpdf2로 만든다. 글은 전부 지어낸 것."""

from datetime import UTC, datetime

from fpdf import FPDF

# 생성 시각을 고정해 같은 인자면 같은 바이트가 되게 한다(같은 PDF는 같은 논문으로 등록).
_CREATED = datetime(2026, 1, 1, tzinfo=UTC)

SENTENCE = (
    "The widget model keeps its original weights frozen and learns a small update. "
    "This sentence is repeated so that the body text has a clear font size. "
)


def _heading(pdf: FPDF, text: str) -> None:
    pdf.set_font("Helvetica", "B", 14)
    pdf.cell(0, 10, text, new_x="LMARGIN", new_y="NEXT")
    pdf.set_font("Helvetica", "", 10)


def _body(pdf: FPDF, times: int = 4) -> None:
    pdf.multi_cell(0, 5, SENTENCE * times, new_x="LMARGIN", new_y="NEXT")
    pdf.ln(2)


def paper_pdf(extra_pages: int = 0, page_format: str = "A4") -> bytes:
    """제목·초록·번호 섹션 3개·참고문헌이 있는 2쪽짜리 글자 PDF."""
    pdf = FPDF(format=page_format)
    pdf.set_creation_date(_CREATED)
    pdf.add_page()
    pdf.set_font("Helvetica", "B", 20)
    pdf.cell(0, 12, "A Tiny Study of Widgets", new_x="LMARGIN", new_y="NEXT")
    pdf.set_font("Helvetica", "", 10)
    pdf.cell(0, 6, "Ada Example", new_x="LMARGIN", new_y="NEXT")
    _heading(pdf, "Abstract")
    _body(pdf, 2)
    _heading(pdf, "1 Introduction")
    _body(pdf)
    _heading(pdf, "2 Method")
    _body(pdf)
    pdf.add_page()
    _heading(pdf, "3 Results")
    _body(pdf)
    for _ in range(extra_pages):
        pdf.add_page()
        _body(pdf, 12)
    _heading(pdf, "References")
    pdf.multi_cell(0, 5, "[1] B. Writer. Widgets before. 2020.", new_x="LMARGIN", new_y="NEXT")
    pdf.multi_cell(0, 5, "[2] C. Author. Widgets after. 2021.", new_x="LMARGIN", new_y="NEXT")
    return bytes(pdf.output())


def scan_pdf() -> bytes:
    """글자 없이 도형만 있는 1쪽(스캔본 흉내)."""
    pdf = FPDF()
    pdf.set_creation_date(_CREATED)
    pdf.add_page()
    pdf.rect(20, 20, 150, 200)
    return bytes(pdf.output())
