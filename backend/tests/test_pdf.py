"""글자 PDF 파서(pypdfium2)와 마크다운 섹션 나누기."""

import time
from pathlib import Path

import pytest

from app.ingest import pdf as pdf_module
from app.ingest.markdown_sections import clean_markdown, split_markdown
from app.ingest.pdf import parse_pdf
from app.ingest.types import BadPdfError, NoTextError
from tests.pdf_factory import paper_pdf, scan_pdf


def _write(tmp_path: Path, data: bytes, name: str = "p.pdf") -> Path:
    path = tmp_path / name
    path.write_bytes(data)
    return path


def test_text_pdf_sections(tmp_path: Path) -> None:
    doc = parse_pdf(_write(tmp_path, paper_pdf()), "pypdfium2")
    assert doc.title == "A Tiny Study of Widgets"
    headings = [s.heading for s in doc.sections]
    assert headings == ["Abstract", "1 Introduction", "2 Method", "3 Results"]
    assert "frozen" in doc.sections[1].markdown
    assert len(doc.references) == 2
    assert doc.page_count == 2


def test_fifteen_pages_under_one_second(tmp_path: Path) -> None:
    path = _write(tmp_path, paper_pdf(extra_pages=13))
    started = time.perf_counter()
    doc = parse_pdf(path, "pypdfium2")
    assert time.perf_counter() - started < 1.0
    assert doc.page_count == 15


def test_scan_and_broken(tmp_path: Path) -> None:
    with pytest.raises(NoTextError):
        parse_pdf(_write(tmp_path, scan_pdf()), "pypdfium2")
    with pytest.raises(BadPdfError):
        parse_pdf(_write(tmp_path, b"%PDF-1.7 nonsense"), "pypdfium2")


def test_default_parser_falls_back_when_model_parser_fails(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    def boom(path: Path, tier: str = "basic") -> str:
        raise RuntimeError("no model")

    monkeypatch.setattr(pdf_module, "mineru_markdown", boom)
    doc = parse_pdf(_write(tmp_path, paper_pdf()))  # 기본값 mineru
    assert [s.heading for s in doc.sections][1] == "1 Introduction"


def test_mineru_command(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    """MinerU는 basic 티어, 전체 쪽, 원격 측정 끔으로 부른다."""
    seen: dict[str, object] = {}

    def fake_run(command: list[str], **kwargs: object) -> None:
        seen["command"] = command
        seen["env"] = kwargs.get("env")
        Path(command[command.index("-o") + 1]).write_text("## 1 Introduction\n\ntext $x$\n")

    # mineru-kit은 선택 설치라 CI에는 없다. 찾는 부분만 가짜로.
    monkeypatch.setattr(pdf_module.shutil, "which", lambda name, path=None: f"/fake/{name}")
    monkeypatch.setattr(pdf_module.subprocess, "run", fake_run)
    markdown = pdf_module.mineru_markdown(tmp_path / "p.pdf")
    command, env = seen["command"], seen["env"]
    assert isinstance(command, list) and isinstance(env, dict)
    assert command[1] == "parse" and command[0].endswith("mineru-kit")
    assert command[command.index("--tier") + 1] == "basic"
    assert command[command.index("-p") + 1] == "all"
    assert env["MINERU_TELEMETRY_DISABLED"] == "1"
    assert "1 Introduction" in markdown


def test_general_document_is_chunked_by_pages() -> None:
    pages = [f"page {n}" for n in range(12)]
    doc = split_markdown("\n".join(pages), "memo", pages)
    assert len(doc.sections) == 3


def test_repeated_body_lines_are_not_treated_as_headers(tmp_path: Path) -> None:
    # 쪽 가장자리에 같은 글이 반복돼도, 본문 중간의 같은 줄까지 지우면 안 된다.
    doc = parse_pdf(_write(tmp_path, paper_pdf(extra_pages=6)), "pypdfium2")
    abstract = next(s for s in doc.sections if s.heading == "Abstract")
    assert "The widget model keeps its original weights frozen" in abstract.markdown


def test_all_caps_headings_use_the_casing_of_the_body() -> None:
    """작은 대문자 글꼴의 제목: 본문에 쓰인 모양으로 되살리고, 줄 끝에서 나뉜 낱말은 붙인다."""
    body = "We propose LoRA for large language models. Low-rank updates aren’t new for mRNA."
    markdown = "\n".join(
        [
            "# LORA: LOW-RANK ADAPTATION OF LARGE LAN-GUAGE MODELS",
            "## ABSTRACT",
            body,
            "## 1 AREN’T EXISTING SOLUTIONS GOOD ENOUGH?",
            body,
            "## 2 HOW DOES $\\Delta W$ COMPARE TO W?",
            body,
            "## II. LOW-RANK UPDATES",
            body,
            "## 3 MRNA LEVELS",
            body,
            "## REFERENCES",
            "[1] A. Author. Widgets. 2020.",
        ]
    )
    doc = split_markdown(markdown)
    assert doc.title == "LoRA: Low-Rank Adaptation Of Large Language Models"
    assert [s.heading for s in doc.sections] == [
        "Abstract",
        "1 Aren’t Existing Solutions Good Enough?",
        "2 How Does $\\Delta W$ Compare To W?",
        "II. Low-Rank Updates",
        "3 mRNA Levels",
    ]


def test_html_tables_become_markdown_tables() -> None:
    """MinerU가 HTML로 내놓는 표는 리더에서 통째로 사라진다. 병합된 칸이 있어도 열을 맞춘다."""
    table = (
        '<table><tr><td rowspan="2">Method</td><td colspan="2">MNLI</td></tr>'
        "<tr><td>Acc</td><td>$|x|$ &amp; F1</td></tr>"
        "<tr><td>LoRA<br>r=4</td><td>91.4</td><td>a|b</td></tr></table>"
    )
    assert clean_markdown(f"before\n{table}\nafter") == (
        "before\n\n"
        "| Method | MNLI |  |\n"
        "| --- | --- | --- |\n"
        "|  | Acc | $\\vert{}x\\vert{}$ & F1 |\n"
        "| LoRA r=4 | 91.4 | a\\|b |\n\n"
        "after"
    )
