"""G1: 실제 arXiv 논문으로 PDF 파서(기본 MinerU basic)가 기준을 넘는지 잰다.

실행: cd backend && uv run python -m bench.g1 [--only mineru,docling]
기준·순서는 docs/spec/26-fixed-decisions.md. 논문 원본은 data/bench/(커밋 안 함)에만 둔다.
"""

import argparse
import asyncio
import json
import logging
import re
import subprocess
import sys
import time
import xml.etree.ElementTree as ElementTree
from pathlib import Path

import httpx

from app.ingest.arxiv_client import USER_AGENT, ArxivClient
from app.ingest.arxiv_html import parse_arxiv_html
from app.ingest.arxiv_url import ArxivId
from app.ingest.types import IngestError
from bench.g1_common import DATA_DIR, RESULT_DIR, count_formulas

logger = logging.getLogger("g1")

PAPERS = [
    "1706.03762",
    "2106.09685",
    "2005.11401",
    "1810.04805",
    "2005.14165",
    "2010.11929",
    "1512.03385",
    "2006.11239",
    "2203.02155",
    "2302.13971",
    "2307.09288",
    "2201.11903",
    "2305.18290",
    "1412.6980",
    "2112.10752",
    "2104.09864",
    "2205.14135",
    "2001.08361",
    "2210.03629",
    "2312.00752",
]
# 우선순위: 기준을 처음 모두 넘는 것을 고른다.
# 첫 번째(MinerU basic)가 기본 파서. 나머지는 --only로 골라 비교할 때만 돈다.
PARSER_ORDER = ["mineru", "mineru-vlm", "docling", "pypdfium2"]
TITLE_TARGET, DISPLAY_TARGET, INLINE_TARGET, SECONDS_TARGET = 0.90, 0.90, 0.50, 5.0


def title_key(heading: str) -> str:
    """제목 비교용: 번호·'Appendix A'·기호를 떼고 글자만."""
    text = re.sub(r"^(appendix\s+)?([a-h]|\d{1,2})(\.\d+)*\.?\s+", "", heading.lower().strip())
    return re.sub(r"[^0-9a-z가-힣]", "", text)


def matched_titles(expected: list[str], found: list[str]) -> int:
    keys = [title_key(h) for h in found]
    count = 0
    for heading in expected:
        key = title_key(heading)
        if key and any(key == k or (len(key) >= 6 and key in k) for k in keys):
            count += 1
    return count


async def fetch_titles() -> dict[str, str]:
    url = "https://export.arxiv.org/api/query"
    async with httpx.AsyncClient(headers={"User-Agent": USER_AGENT}, timeout=30) as client:
        response = await client.get(
            url, params={"id_list": ",".join(PAPERS), "max_results": len(PAPERS)}
        )
        response.raise_for_status()
    ns = {"a": "http://www.w3.org/2005/Atom"}
    titles: dict[str, str] = {}
    for entry in ElementTree.fromstring(response.content).findall("a:entry", ns):
        aid = (entry.findtext("a:id", "", ns).rsplit("/abs/", 1)[-1]).rsplit("v", 1)[0]
        titles[aid] = " ".join(entry.findtext("a:title", "", ns).split())
    return titles


async def fetch_papers(titles: dict[str, str]) -> None:
    client = ArxivClient(max_bytes=60 * 1024 * 1024)  # 실측용이라 앱 상한(15MB)보다 크게
    for paper in [p for p in PAPERS if p in titles]:
        for kind, fetch in (("pdf", client.fetch_pdf), ("html", client.fetch_html)):
            path = DATA_DIR / f"{paper}.{kind}"
            missing = DATA_DIR / f"{paper}.no-{kind}"
            if path.exists() or missing.exists():
                continue
            for attempt in (1, 2):
                try:
                    path.write_bytes(await fetch(ArxivId(paper)))
                    break
                except IngestError as error:
                    if error.code == "ARXIV_UNAVAILABLE" and attempt == 1:
                        continue
                    logger.warning("%s %s 건너뜀: %s", paper, kind, error.code)
                    missing.write_text(error.code)
                    break


def html_truth() -> dict[str, dict[str, object]]:
    truth: dict[str, dict[str, object]] = {}
    for paper in PAPERS:
        path = DATA_DIR / f"{paper}.html"
        if not path.exists():
            continue
        try:
            document = parse_arxiv_html(path.read_bytes())
        except IngestError:
            continue
        markdown = "\n\n".join(s.markdown for s in document.sections)
        total, display = count_formulas(markdown)
        headings = [s.heading for s in document.sections if s.heading != "Abstract"]
        truth[paper] = {"headings": headings, "formulas": total, "display_formulas": display}
    return truth


def summarize(parser: str, truth: dict[str, dict[str, object]]) -> dict[str, object]:
    folder = RESULT_DIR / parser
    rows = {p.stem: json.loads(p.read_text()) for p in folder.glob("*.json") if p.name[0] != "_"}
    meta_path = folder / "_meta.json"
    meta = json.loads(meta_path.read_text()) if meta_path.exists() else {}
    if not rows:
        return {"ran": False, **meta}
    seconds = sum(r["seconds"] for r in rows.values() if "seconds" in r)
    pages = sum(r["pages"] for r in rows.values() if "seconds" in r)
    matched = expected_total = close_count = compared = 0
    display_ratios: list[float] = []
    inline_ratios: list[float] = []
    for paper, expected in truth.items():
        row = rows.get(paper)
        if row is None:
            continue
        compared += 1
        found = [h for h in row.get("headings", []) if h.lower() != "abstract"]
        matched += matched_titles(expected["headings"], found)
        expected_total += len(expected["headings"])
        close_count += "error" not in row and abs(len(found) - len(expected["headings"])) <= 1
        inline_expected = expected["formulas"] - expected["display_formulas"]
        inline_found = row.get("formulas", 0) - row.get("display_formulas", 0)
        if expected["display_formulas"]:
            ratio = row.get("display_formulas", 0) / expected["display_formulas"]
            display_ratios.append(min(1.0, ratio))
        if inline_expected:
            inline_ratios.append(min(1.0, inline_found / inline_expected))

    def mean(values: list[float]) -> float:
        return round(sum(values) / len(values), 3) if values else 0.0

    title_rate = matched / expected_total if expected_total else 0.0
    per_page = seconds / pages if pages else 0.0
    display_rate, inline_rate = mean(display_ratios), mean(inline_ratios)
    return {
        "ran": True,
        "papers": len(rows),
        "errors": sum(1 for r in rows.values() if "error" in r),
        "compared_with_html": compared,
        "section_title_match": round(title_rate, 3),
        "section_count_within_1": round(close_count / compared, 3) if compared else 0.0,
        "display_formula": display_rate,
        "inline_formula": inline_rate,
        "seconds_per_page": round(per_page, 3),
        "total_pages": pages,
        "passed": bool(
            title_rate >= TITLE_TARGET
            and display_rate >= DISPLAY_TARGET
            and inline_rate >= INLINE_TARGET
            and per_page <= SECONDS_TARGET
        ),
        **meta,
    }


def main() -> None:
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(message)s")
    args = argparse.ArgumentParser()
    args.add_argument("--only", default="mineru,pypdfium2")
    args.add_argument("--summary-only", action="store_true")
    options = args.parse_args()
    DATA_DIR.mkdir(parents=True, exist_ok=True)

    titles_path = RESULT_DIR / "titles.json"
    if titles_path.exists():
        titles = json.loads(titles_path.read_text())
    else:
        titles = asyncio.run(fetch_titles())
        RESULT_DIR.mkdir(parents=True, exist_ok=True)
        titles_path.write_text(json.dumps(titles, indent=1, ensure_ascii=False))
        time.sleep(3)
    logger.info("제목 확인 %d/%d", len(titles), len(PAPERS))
    if not options.summary_only:
        asyncio.run(fetch_papers(titles))
        for parser in options.only.split(","):
            logger.info("파서 실행: %s", parser)
            subprocess.run([sys.executable, "-m", "bench.g1_worker", parser], check=False)

    truth = html_truth()
    table = {parser: summarize(parser, truth) for parser in PARSER_ORDER}
    report = {
        "papers_requested": len(PAPERS),
        "titles_found": len(titles),
        "pdf_downloaded": len(list(DATA_DIR.glob("*.pdf"))),
        "html_with_sections": len(truth),
        "criteria": {
            "section_title_match": TITLE_TARGET,
            "display_formula": DISPLAY_TARGET,
            "inline_formula": INLINE_TARGET,
            "seconds_per_page": SECONDS_TARGET,
        },
        "parsers": table,
        "default_parser": "mineru",  # MinerU basic(명세 갱신으로 고정)
        "default_passed": bool(table["mineru"].get("passed")),
        "papers": {p: {"title": titles.get(p), "html": p in truth} for p in PAPERS},
    }
    out = Path(__file__).parent / "results" / "g1.json"
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(json.dumps(report, indent=2, ensure_ascii=False) + "\n")
    logger.info("결과: %s", json.dumps(table, ensure_ascii=False))
    logger.info("기본 파서 mineru(basic) 기준 통과: %s", report["default_passed"])


if __name__ == "__main__":
    main()
