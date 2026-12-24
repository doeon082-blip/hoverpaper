"""arXiv 주소 해석, HTML 파서, 받기 클라이언트. 네트워크는 쓰지 않는다(respx)."""

from pathlib import Path

import httpx
import pytest
import respx

from app.ingest.arxiv_client import ArxivClient
from app.ingest.arxiv_html import parse_arxiv_html
from app.ingest.arxiv_url import ArxivId, parse_arxiv_url
from app.ingest.types import (
    ArxivNotFoundError,
    ArxivUnavailableError,
    NoHtmlError,
    NoSectionsError,
    TooLargeError,
)

SAMPLE = (Path(__file__).parent / "fixtures" / "arxiv_sample.html").read_bytes()


@pytest.mark.parametrize(
    ("text", "expected"),
    [
        ("https://arxiv.org/abs/2106.09685", "2106.09685"),
        ("https://arxiv.org/abs/2106.09685v2", "2106.09685v2"),
        ("http://www.arxiv.org/pdf/1706.03762v7.pdf", "1706.03762v7"),
        ("https://arxiv.org/html/2005.11401v4", "2005.11401v4"),
        ("export.arxiv.org/abs/2005.11401", "2005.11401"),
        ("arXiv:2005.11401", "2005.11401"),
        ("  2005.11401  ", "2005.11401"),
        ("https://arxiv.org/abs/cs/0112017", "cs/0112017"),
        ("https://arxiv.org/abs/2106.09685?context=cs#x", "2106.09685"),
        # 화면이 받아 주는 다른 읽기 사이트의 논문 링크(번호만 뽑는다).
        ("https://huggingface.co/papers/2106.09685", "2106.09685"),
        ("huggingface.co/papers/2106.09685", "2106.09685"),
        ("https://www.alphaxiv.org/abs/2106.09685v2", "2106.09685v2"),
        ("alphaxiv.org/overview/2106.09685", "2106.09685"),
    ],
)
def test_url_table(text: str, expected: str) -> None:
    assert str(parse_arxiv_url(text)) == expected


@pytest.mark.parametrize(
    "text",
    [
        "",
        "hello",
        "https://evil.example/abs/2106.09685",
        "https://arxiv.org.evil.example/abs/2106.09685",
        "https://user@arxiv.org/abs/2106.09685",
        "https://arxiv.org:8080/abs/2106.09685",
        "file:///etc/passwd",
        "https://huggingface.co/2106.09685",
        "https://huggingface.co.evil.example/papers/2106.09685",
        "https://arxiv.org/abs/../../etc",
        "2106.０９６８５",  # 전각 숫자는 arXiv 번호가 아니다
    ],
)
def test_bad_urls(text: str) -> None:
    with pytest.raises(ValueError):
        parse_arxiv_url(text)


def test_html_fixture() -> None:
    doc = parse_arxiv_html(SAMPLE)
    assert doc.title == "A Tiny Study of Widgets"
    assert doc.authors == ["Ada Example", "Grace Sample"]
    assert [s.heading for s in doc.sections] == [
        "Abstract",
        "1 Introduction",
        "2 Method",
        "3 Results",
    ]
    abstract, intro, method, results = (s.markdown for s in doc.sections)
    assert "costs \\$5 less" in abstract
    assert "$W\\in\\mathbb{R}^{d\\times d}$" in intro
    assert "- It is small." in intro
    assert "$$\nh=Wx+BAx \\tag{1}\n$$" in method
    assert "### 2.1 Initialization" in method
    assert "| Model | Score |" in results and "> Table 1: Scores of each widget." in results
    assert len(doc.references) == 2 and "Widgets before" in doc.references[0]
    assert doc.license_url == "https://creativecommons.org/licenses/by/4.0/"


def test_a_license_link_inside_the_text_is_not_the_papers_license() -> None:
    link = '<a href="https://creativecommons.org/licenses/by/4.0/">CC BY</a>'
    html = f"""<article class="ltx_document"><h1 class="ltx_title_document">T</h1>
    <section class="ltx_section"><h2 class="ltx_title">1 Intro</h2><p>Image from {link}.</p>
    <figure><figcaption>Reused under {link}</figcaption></figure></section></article>"""
    assert parse_arxiv_html(html.encode()).license_url is None


def test_html_without_sections_is_rejected() -> None:
    html = b"""<article class="ltx_document"><h1 class="ltx_title_document">T</h1>
    <div class="ltx_abstract"><p>only abstract</p></div></article>"""
    with pytest.raises(NoSectionsError):
        parse_arxiv_html(html)
    with pytest.raises(NoHtmlError):
        parse_arxiv_html(b"<html><body>conversion failed</body></html>")


def _client(**kwargs: object) -> ArxivClient:
    return ArxivClient(min_interval=0, **kwargs)  # type: ignore[arg-type]


@respx.mock
async def test_fetch_html_and_missing() -> None:
    respx.get("https://arxiv.org/html/2106.09685").respond(200, content=b"ok")
    respx.get("https://arxiv.org/html/2106.00000").respond(404)
    respx.get("https://arxiv.org/pdf/2106.00000").respond(404)
    client = _client()
    assert await client.fetch_html(ArxivId("2106.09685")) == b"ok"
    with pytest.raises(NoHtmlError):
        await client.fetch_html(ArxivId("2106.00000"))
    with pytest.raises(ArxivNotFoundError):
        await client.fetch_pdf(ArxivId("2106.00000"))


@respx.mock
async def test_redirect_stays_on_arxiv() -> None:
    aid = ArxivId("2106.09685")
    respx.get("https://arxiv.org/html/2106.09685").respond(
        302, headers={"location": "https://evil.example/x"}
    )
    evil = respx.get("https://evil.example/x").respond(200)
    with pytest.raises(ArxivUnavailableError):
        await _client().fetch_html(aid)
    assert not evil.called


@respx.mock
async def test_size_limit_and_network_error() -> None:
    respx.get("https://arxiv.org/html/2106.09685").respond(200, content=b"x" * 11)
    respx.get("https://arxiv.org/html/1706.03762").mock(side_effect=httpx.ConnectError("down"))
    client = _client(max_bytes=10)
    with pytest.raises(TooLargeError):
        await client.fetch_html(ArxivId("2106.09685"))
    with pytest.raises(ArxivUnavailableError):
        await client.fetch_html(ArxivId("1706.03762"))


@respx.mock
async def test_requests_are_spaced(monkeypatch: pytest.MonkeyPatch) -> None:
    respx.get(url__startswith="https://arxiv.org/").respond(200, content=b"ok")
    waits: list[float] = []

    async def fake_sleep(seconds: float) -> None:
        waits.append(seconds)

    monkeypatch.setattr("app.ingest.arxiv_client.asyncio.sleep", fake_sleep)
    client = ArxivClient()
    await client.fetch_html(ArxivId("2106.09685"))
    await client.fetch_html(ArxivId("1706.03762"))
    assert waits and 2.5 < waits[-1] <= 3.0


@respx.mock
async def test_temporary_failure_is_retried_once() -> None:
    route = respx.get("https://arxiv.org/html/2106.09685").mock(
        side_effect=[httpx.ConnectError("blip"), httpx.Response(200, content=b"ok")]
    )
    assert await _client().fetch_html(ArxivId("2106.09685")) == b"ok"
    assert route.call_count == 2
