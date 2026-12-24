"""arXiv HTML(LaTeXML) 판을 섹션별 마크다운으로 바꾼다. 수식은 원래 LaTeX를 그대로 살린다."""

import re
from collections.abc import Iterator

from selectolax.lexbor import LexborHTMLParser, LexborNode

from app.ingest.types import NoHtmlError, NoSectionsError, ParsedDocument, ParsedSection

_TOP_SECTION_CLASSES = {"ltx_section", "ltx_appendix", "ltx_chapter"}
_SKIP_TAGS = {"script", "style", "button", "nav", "header", "footer", "img", "svg", "-comment"}
# 각주, 저자 소속 표시 등 본문 흐름을 끊는 것은 뺀다.
_SKIP_CLASSES = {"ltx_note", "ltx_role_footnote", "ltx_ERROR", "ltx_page_footer", "ltx_toc"}
_WHITESPACE = re.compile(r"\s+")
_NAME_PARTICLES = ("van", "von", "de", "der", "le", "da")


def _classes(node: LexborNode) -> set[str]:
    return set((node.attributes.get("class") or "").split())


def _skipped(node: LexborNode) -> bool:
    return node.tag in _SKIP_TAGS or bool(_classes(node) & _SKIP_CLASSES)


def _children(node: LexborNode) -> Iterator[LexborNode]:
    yield from node.iter(include_text=True)


def _escape(text: str) -> str:
    # 본문의 $, *, ` 가 수식·강조·코드로 잘못 읽히지 않게 한다.
    return text.replace("$", "\\$").replace("*", "\\*").replace("`", "\\`")


def _latex(math: LexborNode) -> str:
    """math 요소에서 LaTeX 원문을 꺼낸다(alttext, 없으면 annotation)."""
    alt = math.attributes.get("alttext")
    if not alt:
        annotation = math.css_first('annotation[encoding="application/x-tex"]')
        alt = annotation.text() if annotation is not None else math.text()
    # LaTeX 주석(%)이 줄을 삼키지 않게 지우고 한 줄로 만든다.
    alt = re.sub(r"(?<!\\)%[^\n]*\n", " ", alt)
    return _WHITESPACE.sub(" ", alt).strip()


def _inline(node: LexborNode) -> str:
    """글자 흐름 안의 요소를 마크다운 한 줄로."""
    if node.tag == "-text":
        return _escape(_WHITESPACE.sub(" ", node.text(deep=True)))
    if _skipped(node):
        return ""
    if node.tag == "math":
        latex = _latex(node)
        if not latex:
            return ""
        return f" $${latex}$$ " if node.attributes.get("display") == "block" else f"${latex}$"
    if node.tag == "br":
        return " "
    inner = "".join(_inline(child) for child in _children(node))
    if node.tag == "code" or "ltx_font_typewriter" in _classes(node):
        plain = node.text(deep=True).strip()
        return f"`{plain}`" if plain and "`" not in plain else inner
    if "ltx_tag" in _classes(node):
        return f"{inner.strip()} "
    return inner


def _text_of(node: LexborNode) -> str:
    return _WHITESPACE.sub(" ", _inline(node)).strip()


def _equation(table: LexborNode) -> str:
    """번호 붙은 수식 표를 $$ 블록으로. 한 줄(tr)의 수식 조각은 이어 붙인다."""
    blocks: list[str] = []
    rows = table.css("tr") or [table]
    for row in rows:
        parts = [_latex(m) for m in row.css("math")]
        latex = " ".join(p.replace("\\displaystyle ", "") for p in parts if p)
        if not latex:
            continue
        tag = row.css_first(".ltx_tag_equation")
        number = tag.text().strip().strip("()") if tag is not None else ""
        if number and "\\tag" not in latex:
            latex = f"{latex} \\tag{{{number}}}"
        blocks.append(f"$$\n{latex}\n$$")
    return "\n\n".join(blocks)


def _table(table: LexborNode) -> str:
    """단순한 표는 GFM 표로. 병합 셀은 내용만 같은 줄에 둔다."""
    rows: list[list[str]] = []
    for row in table.css("tr, .ltx_tr"):
        cells = [
            _text_of(cell).replace("|", "\\|")
            for cell in row.iter()
            if cell.tag in ("td", "th") or _classes(cell) & {"ltx_td", "ltx_th"}
        ]
        if cells:
            rows.append(cells)
    if not rows:
        return _text_of(table)
    width = max(len(row) for row in rows)
    padded = [row + [""] * (width - len(row)) for row in rows]
    lines = ["| " + " | ".join(padded[0]) + " |", "|" + " --- |" * width]
    lines += ["| " + " | ".join(row) + " |" for row in padded[1:]]
    return "\n".join(lines)


def _list(node: LexborNode, ordered: bool) -> str:
    items: list[str] = []
    for number, li in enumerate((c for c in node.iter() if c.tag == "li"), start=1):
        # LaTeXML이 넣은 글머리표(•, 1.)는 마크다운 표시로 바꾼다.
        for tag in li.css(".ltx_tag_item"):
            tag.decompose()
        body = "\n".join(_blocks(li, depth=3)).strip()
        if not body:
            continue
        marker = f"{number}." if ordered else "-"
        indented = body.replace("\n", "\n" + " " * (len(marker) + 1))
        items.append(f"{marker} {indented}")
    return "\n".join(items)


def _blocks(node: LexborNode, depth: int) -> list[str]:
    """블록 요소의 자식들을 문단·수식·표·목록 조각으로 바꾼다."""
    out: list[str] = []
    buffer: list[str] = []

    def flush() -> None:
        text = _WHITESPACE.sub(" ", "".join(buffer)).strip()
        buffer.clear()
        if text:
            out.append(text)

    for child in _children(node):
        if child.tag == "-text":
            buffer.append(_inline(child))
            continue
        if _skipped(child):
            continue
        classes = _classes(child)
        tag = child.tag
        if tag in ("h1", "h2", "h3", "h4", "h5", "h6"):
            flush()
            title = _text_of(child)
            if not title:
                continue
            if classes & {"ltx_title_paragraph", "ltx_title_theorem", "ltx_runin"}:
                out.append(f"**{title}**")
            else:
                out.append(f"{'#' * min(depth, 5)} {title}")
        elif classes & {"ltx_equation", "ltx_equationgroup", "ltx_eqn_table"}:
            flush()
            out.append(_equation(child))
        elif tag == "table" or "ltx_tabular" in classes:
            flush()
            out.append(_table(child))
        elif tag in ("ul", "ol"):
            flush()
            out.append(_list(child, ordered=tag == "ol" or "ltx_enumerate" in classes))
        elif tag == "pre" or classes & {"ltx_listing", "ltx_verbatim"}:
            flush()
            lines = child.css(".ltx_listingline")
            code = "\n".join(line.text().rstrip() for line in lines) if lines else child.text()
            out.append(f"```\n{code.strip(chr(10))}\n```")
        elif tag == "figcaption" or "ltx_caption" in classes:
            flush()
            caption = _text_of(child)
            if caption:
                out.append(f"> {caption}")
        elif tag == "section":
            flush()
            out.extend(_blocks(child, depth + 1))
        elif tag in ("p", "div", "figure", "article", "blockquote", "dl", "dd", "dt") or (
            "ltx_para" in classes or "ltx_p" in classes
        ):
            flush()
            out.extend(_blocks(child, depth))
        else:
            buffer.append(_inline(child))
    flush()
    return [block for block in out if block]


def _is_top_section(node: LexborNode) -> bool:
    if not _classes(node) & _TOP_SECTION_CLASSES:
        return False
    parent = node.parent
    while parent is not None:
        if parent.tag == "section" and _classes(parent) & _TOP_SECTION_CLASSES:
            return False
        parent = parent.parent
    return True


def _section(node: LexborNode) -> ParsedSection:
    heading = ""
    title = next((c for c in node.iter() if "ltx_title" in _classes(c)), None)
    if title is not None:
        heading = _text_of(title)
        title.decompose()
    return ParsedSection(heading or "본문", "\n\n".join(_blocks(node, depth=3)))


def _authors(root: LexborNode) -> list[str]:
    names: list[str] = []
    for person in root.css(".ltx_authors .ltx_personname"):
        for junk in person.css("sup, math, .ltx_note, .ltx_font_typewriter, a[href^='mailto']"):
            junk.decompose()
        # 한 칸에 여러 저자를 줄바꿈·쉼표로 넣는 논문이 많다.
        text = person.text(separator="\n")
        for part in re.split(r"[\n,;&]| and |\s{2,}|\\AND", text):
            name = _WHITESPACE.sub(" ", part).strip(" *†‡§¶0123456789")
            words = name.split()
            looks_like_name = 2 <= len(words) <= 5 and "@" not in name and len(name) <= 60
            capitalized = all(w[0].isupper() or w in _NAME_PARTICLES for w in words)
            if looks_like_name and capitalized and name not in names:
                names.append(name)
    return names[:100]


def _references(root: LexborNode) -> list[str]:
    references: list[str] = []
    for item in root.css(".ltx_bibitem"):
        for tag in item.css(".ltx_tag_bibitem, .ltx_bib_cited"):
            tag.decompose()
        references.append(_text_of(item))
    return references


def _license(root: LexborNode) -> str | None:
    """논문 자체의 CC 표시. 본문 섹션·그림·표 안의 링크는 남의 자료 출처일 수 있어 뺀다.

    클라우드 모드는 이 값으로 본문을 저장할지 정하므로 넓게 잡으면 안 된다.
    """
    for link in root.css(
        'a[href*="creativecommons.org/licenses"], a[href*="creativecommons.org/publicdomain"]'
    ):
        parent = link.parent
        while parent is not None and parent.tag not in ("section", "figure", "table"):
            parent = parent.parent
        if parent is None:
            return link.attributes.get("href")
    return None


def parse_arxiv_html(html: bytes) -> ParsedDocument:
    """arXiv HTML 한 편을 ParsedDocument로. 본문 섹션이 0개면 NoSectionsError."""
    parser = LexborHTMLParser(html)
    root = parser.css_first("article.ltx_document") or parser.css_first(".ltx_page_content")
    if root is None:
        # 변환 실패 안내 페이지처럼 논문 본문이 없는 응답.
        raise NoHtmlError()
    license_url = _license(parser.body) if parser.body is not None else None
    title_node = root.css_first("h1.ltx_title_document") or root.css_first("h1")
    title = ""
    if title_node is not None:
        for note in title_node.css(".ltx_note"):
            note.decompose()
        title = _text_of(title_node)
    authors = _authors(root)
    references = _references(root)

    sections: list[ParsedSection] = []
    abstract = root.css_first(".ltx_abstract")
    if abstract is not None:
        for heading in abstract.css(".ltx_title_abstract"):
            heading.decompose()
        body = "\n\n".join(_blocks(abstract, depth=3))
        if body:
            sections.append(ParsedSection("Abstract", body))
        abstract.decompose()
    for node in [n for n in root.css("section") if _is_top_section(n)]:
        section = _section(node)
        if section.markdown:
            sections.append(section)

    if not any(s.heading != "Abstract" for s in sections):
        # 섹션이 하나도 없는 HTML(PDF를 통째로 끼운 논문 등)은 PDF로 읽게 넘긴다.
        raise NoSectionsError("HTML에 본문 섹션이 없어요. PDF로 읽어요.")
    return ParsedDocument(
        title=title or "제목 없음",
        authors=authors,
        sections=sections,
        references=references,
        license_url=license_url,
    )
