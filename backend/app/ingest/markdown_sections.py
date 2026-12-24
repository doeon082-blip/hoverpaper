"""제목(#)이 표시된 마크다운을 논문 섹션 구조로 나눈다. PDF 파서 3종이 함께 쓴다."""

import re
from collections import Counter, defaultdict
from dataclasses import dataclass

from selectolax.lexbor import LexborHTMLParser, LexborNode

from app.ingest.types import ParsedDocument, ParsedSection

WHOLE_BODY_HEADING = "본문 전체"
_HEADING = re.compile(r"^(#{1,6})\s+(.*?)\s*#*$")
# 제목은 대문자·한글·따옴표로 시작해야 한다("7 epochs, ..." 같은 표 속 글자를 거른다).
# 'mRNA', 'pH'처럼 소문자 뒤에 대문자가 오는 말은 제목으로 친다.
_NUMBERED = re.compile(r"^(\d{1,2})\.?\s+((?:[A-Z가-힣`'\"(\[]|[a-z]{1,3}-?[A-Z]).*)$")
_SUB_NUMBERED = re.compile(r"^(?:\d{1,2}|[A-H])(?:\.\d{1,2})+\.?\s+\S.*$")
_ROMAN = re.compile(r"^(I|II|III|IV|V|VI|VII|VIII|IX|X)\.\s+(\S.*)$")
_APPENDIX = re.compile(r"^(?:Appendix\s+([A-Z])\b.*|([A-H])\.?\s+[A-Z].*)$", re.IGNORECASE)
_REFERENCES = re.compile(
    r"^(?:\d{1,2}\.?\s+)?(references|bibliography|참고\s?문헌)$", re.IGNORECASE
)
_STANDALONE = re.compile(
    r"^(abstract|introduction|related work|background|method|methods|experiments|results|"
    r"discussion|conclusion|conclusions|limitations|broader impact|"
    r"acknowledg(?:e)?ments?(?: and .*)?|appendix|appendices|supplementary material|"
    r"초록|서론|결론)$",
    re.IGNORECASE,
)
# 번호 매긴 논문에서 번호 없이도 최상위인 제목. "Method" 같은 말은 그림·표 속에도 있어 뺀다.
_UNNUMBERED_TOP = re.compile(
    r"^(abstract|acknowledg(?:e)?ments?(?: and .*)?|appendix|appendices|"
    r"supplementary material|broader impact|초록)$",
    re.IGNORECASE,
)
_ABSTRACT = re.compile(r"^(abstract|초록)\b", re.IGNORECASE)
_ARXIV_OR_DOI = re.compile(r"arXiv:\s*\d{4}\.\d{4,5}|\b10\.\d{4,9}/\S+", re.IGNORECASE)
_CITATION = re.compile(r"\[\d{1,3}(?:\s*[,–-]\s*\d{1,3})*\]")
_REF_MARK = re.compile(r"(?m)^\s*(?:[-*]\s*)?\[(\d{1,3})\]\s*")
# PDF 파서가 본문에 끼워 넣는 그림(base64)은 저장·LLM 입력을 부풀려서 뺀다.
_IMAGE = re.compile(r"!\[[^\]]*\]\([^)]*\)")
_HTML_TAG = re.compile(r"</?(?:sup|sub|br|span|b|i|u|em|strong|div|p)\b[^>]*>", re.IGNORECASE)
_WORD = re.compile(r"[A-Za-z]+(?:['’][A-Za-z]+)*(?:-[A-Za-z0-9]+)*")
_ROMAN_WORD = re.compile(r"[IVX]{2,}")
_MATH = re.compile(r"(\$[^$]*\$)")
_HANGUL = re.compile(r"[가-힣]")
_TABLE = re.compile(r"<table\b.*?</table>", re.IGNORECASE | re.DOTALL)


@dataclass
class _Heading:
    line: int
    level: int
    text: str


def _word_forms(lines: list[str]) -> dict[str, str]:
    """본문에 가장 많이 쓰인 글자 모양(LoRA, GPT-3, language). 대문자 제목을 되살릴 때 본다."""
    counts: defaultdict[str, Counter[str]] = defaultdict(Counter)
    for line in lines:
        if not line.startswith("#"):
            for word in _WORD.findall(line):
                counts[word.lower()][word] += 1
    return {key: seen.most_common(1)[0][0] for key, seen in counts.items()}


def _recase(word: str, forms: dict[str, str]) -> str:
    if len(word) < 2 or _ROMAN_WORD.fullmatch(word):
        return word
    key = word.lower()
    # 'LAN-GUAGE'처럼 줄 끝에서 나뉜 낱말: 붙인 것만 본문에 있으면 붙인다('LOW-RANK'는 그대로).
    if key not in forms and key.replace("-", "") in forms:
        key = key.replace("-", "")
    parts = forms.get(key, key).split("-")
    # LoRA처럼 안쪽에 대문자가 있으면 그대로, 나머지는 첫 글자만 대문자.
    return "-".join(p if any(c.isupper() for c in p[1:]) else p.capitalize() for p in parts)


def _clean(text: str, forms: dict[str, str] | None = None) -> str:
    text = re.sub(r"\s+", " ", text.replace("**", "").replace("__", "")).strip()
    # 작은 대문자 글꼴 때문에 전부 대문자로 뽑힌 제목은 읽기 좋게 바꾼다. 수식($…$)은 그대로.
    # str.title()은 'Aren’T', 'Lora'처럼 만들어 쓰지 않는다.
    parts = _MATH.split(text)
    words = [w for part in parts[::2] for w in _WORD.findall(part) if len(w) > 1]
    if len(text) <= 4 or _HANGUL.search(text) or not words or not all(w.isupper() for w in words):
        return text
    parts[::2] = [_WORD.sub(lambda m: _recase(m[0], forms or {}), part) for part in parts[::2]]
    return "".join(parts)


def _span(cell: LexborNode, name: str) -> int:
    value = cell.attributes.get(name) or ""
    return max(1, min(int(value), 50)) if value.isdigit() else 1


def _cell_text(cell: LexborNode) -> str:
    # 칸 안의 '|'는 표의 칸막이로 읽힌다. 수식 안에서는 TeX의 \vert로 바꾼다.
    parts = _MATH.split(" ".join(cell.text().split()))
    parts[::2] = [part.replace("|", "\\|") for part in parts[::2]]
    parts[1::2] = [part.replace("|", "\\vert{}") for part in parts[1::2]]
    return "".join(parts)


def _pipe_table(html: str) -> str:
    """HTML 표 하나를 GFM 표로. 병합된 칸은 첫 칸에 글을 두고 나머지는 비워 열을 맞춘다."""
    rows: list[list[str]] = []
    below: dict[int, int] = {}  # 열 번호 → 위의 병합 칸이 더 차지하는 줄 수

    def skip(row: list[str]) -> None:
        while below.get(len(row), 0) > 0:
            below[len(row)] -= 1
            row.append("")

    for line in LexborHTMLParser(re.sub(r"<br\s*/?>", " ", html)).css("tr"):
        row: list[str] = []
        for cell in line.css("td, th"):
            skip(row)
            across, down = _span(cell, "colspan"), _span(cell, "rowspan")
            if down > 1:
                below.update(dict.fromkeys(range(len(row), len(row) + across), down - 1))
            row.extend([_cell_text(cell)] + [""] * (across - 1))
        skip(row)
        rows.append(row)
    width = max((len(row) for row in rows), default=0)
    if not width:
        return ""
    lines = ["| " + " | ".join(row + [""] * (width - len(row))) + " |" for row in rows]
    lines.insert(1, "|" + " --- |" * width)
    return "\n".join(lines)


def tables_to_markdown(markdown: str) -> str:
    """파서가 HTML로 내놓는 표를 GFM 표로. 리더는 HTML을 그리지 않아 표가 통째로 사라진다."""
    return _TABLE.sub(lambda match: f"\n\n{_pipe_table(match[0])}\n\n", markdown)


def clean_markdown(markdown: str) -> str:
    """그림과 화면에 못 그리는 HTML 태그를 지우고 빈 줄을 정리한다."""
    text = _HTML_TAG.sub("", tables_to_markdown(_IMAGE.sub("", markdown)))
    return re.sub(r"\n{3,}", "\n\n", text).strip()


def _headings(lines: list[str], forms: dict[str, str] | None = None) -> list[_Heading]:
    found: list[_Heading] = []
    in_code = False
    for number, line in enumerate(lines):
        if line.startswith("```"):
            in_code = not in_code
        match = None if in_code else _HEADING.match(line)
        if match:
            found.append(_Heading(number, len(match.group(1)), _clean(match.group(2), forms)))
    return found


def _top_level(headings: list[_Heading]) -> set[int]:
    """최상위 섹션이 시작하는 줄 번호. 번호 매긴 논문이면 번호가 이어지는 것만 최상위."""
    numbered = [h for h in headings if _NUMBERED.match(h.text) or _ROMAN.match(h.text)]
    if len(numbered) < 2:
        if not headings:
            return set()
        level = min(h.level for h in headings)
        same = [h for h in headings if h.level == level and not _SUB_NUMBERED.match(h.text)]
        return {h.line for h in same}

    top: set[int] = set()
    last_number = 0
    last_letter = ""
    for heading in headings:
        numbered_match = _NUMBERED.match(heading.text)
        if numbered_match:
            value = int(numbered_match.group(1))
            # 표 안 숫자 같은 오탐을 막으려고 번호가 거의 이어질 때만 인정한다.
            if last_number < value <= last_number + 2:
                top.add(heading.line)
                last_number = value
            continue
        if (
            _ROMAN.match(heading.text)
            or _UNNUMBERED_TOP.match(heading.text)
            or _REFERENCES.match(heading.text)
        ):
            top.add(heading.line)
            continue
        appendix = _APPENDIX.match(heading.text)
        if appendix and last_number and not _SUB_NUMBERED.match(heading.text):
            letter = (appendix.group(1) or appendix.group(2) or "").upper()
            # 부록은 A부터 알파벳 순서. 중간 하나를 못 읽어도 뒤는 살린다.
            if (letter == "A" and not last_letter) or (last_letter and letter > last_letter):
                top.add(heading.line)
                last_letter = letter
    return top


def split_references(text: str) -> list[str]:
    """참고문헌 구역을 항목 목록으로. [n] 표시가 있으면 번호 순서를 지킨다."""
    marks = list(_REF_MARK.finditer(text))
    if len(marks) >= 2:
        items: dict[int, str] = {}
        for index, mark in enumerate(marks):
            end = marks[index + 1].start() if index + 1 < len(marks) else len(text)
            items[int(mark.group(1))] = _clean(text[mark.end() : end])
        return [items.get(n, "") for n in range(1, max(items) + 1)]
    return [
        _clean(block) for block in re.split(r"\n\s*\n|\n[-*] ", text) if len(_clean(block)) > 20
    ]


def is_paper(markdown: str) -> bool:
    """5가지 단서 중 3가지 이상이면 논문 모드."""
    headings = _headings(markdown.splitlines())
    signals = [
        any(_ABSTRACT.match(h.text) for h in headings)
        or bool(re.search(r"(?mi)^abstract\b", markdown)),
        sum(1 for h in headings if _NUMBERED.match(h.text) or _ROMAN.match(h.text)) >= 2,
        any(_REFERENCES.match(h.text) for h in headings),
        bool(_ARXIV_OR_DOI.search(markdown)),
        len(_CITATION.findall(markdown)) >= 2,
    ]
    return sum(signals) >= 3


def split_markdown(
    markdown: str, fallback_title: str = "", page_texts: list[str] | None = None
) -> ParsedDocument:
    """마크다운을 섹션으로 나눈다. 제목이 없는 일반 문서는 5쪽씩 끊는다."""
    markdown = clean_markdown(markdown)
    lines = markdown.splitlines()
    forms = _word_forms(lines)
    headings = _headings(lines, forms)

    # 첫 제목이 번호도 표준 이름도 아니면 문서 제목으로 본다.
    title = fallback_title
    if headings:
        first = headings[0]
        if not (
            _NUMBERED.match(first.text)
            or _STANDALONE.match(first.text)
            or _REFERENCES.match(first.text)
        ):
            title = first.text or title
            headings = headings[1:]
            lines = lines[first.line + 1 :]
            headings = [_Heading(h.line - first.line - 1, h.level, h.text) for h in headings]

    paper = is_paper(markdown)
    top = _top_level(headings) if paper else {h.line for h in headings}
    references: list[str] = []
    sections: list[ParsedSection] = []

    if top:
        starts = sorted(top)
        preamble = "\n".join(lines[: starts[0]]).strip()
        has_abstract = any(_ABSTRACT.match(h.text) for h in headings)
        if preamble and not has_abstract:
            inline = re.search(r"(?is)(?:^|\n)\s*abstract[\s.:—-]+(.+)", preamble)
            if inline:
                sections.append(ParsedSection("Abstract", inline.group(1).strip()))
            elif len(preamble) > 600:
                sections.append(
                    ParsedSection("Abstract" if paper else WHOLE_BODY_HEADING, preamble)
                )
        by_line = {h.line: h.text for h in headings}
        for index, start in enumerate(starts):
            end = starts[index + 1] if index + 1 < len(starts) else len(lines)
            heading = by_line[start]
            body_lines: list[str] = []
            for line in lines[start + 1 : end]:
                sub = _HEADING.match(line)
                body_lines.append(f"### {_clean(sub.group(2), forms)}" if sub else line)
            body = "\n".join(body_lines).strip()
            if _REFERENCES.match(heading):
                references = split_references(body)
            elif body:
                sections.append(ParsedSection(heading, body))

    if not sections:
        if page_texts and len(page_texts) > 5 and not paper:
            for start in range(0, len(page_texts), 5):
                body = "\n\n".join(page_texts[start : start + 5]).strip()
                if body:
                    end = min(start + 5, len(page_texts))
                    sections.append(ParsedSection(f"{start + 1}–{end}쪽", body))
        elif markdown.strip():
            sections.append(ParsedSection(WHOLE_BODY_HEADING, markdown.strip()))

    return ParsedDocument(
        title=title or "제목 없음",
        authors=[],
        sections=sections,
        references=references,
        page_count=len(page_texts) if page_texts else None,
    )
