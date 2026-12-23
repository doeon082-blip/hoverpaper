"""파서 하나로 모든 PDF를 읽는 워커. 별도 프로세스라 최대 메모리를 파서별로 잴 수 있다."""

import json
import logging
import resource
import sys
import time

import pypdfium2 as pdfium

from app.ingest import pdf as pdf_ingest
from app.ingest.markdown_sections import clean_markdown, split_markdown
from bench.g1_common import DATA_DIR, RESULT_DIR, count_formulas

logger = logging.getLogger("g1.worker")
SLOW_LIMIT_SECONDS = 5.0


def run_one(parser: str, path) -> tuple[list[str], str]:
    if parser == "pypdfium2":
        document = pdf_ingest._parse_with_pypdfium2(path)
        return [s.heading for s in document.sections], "\n\n".join(
            s.markdown for s in document.sections
        )
    if parser == "docling":
        markdown = pdf_ingest.docling_markdown(path)
    else:
        # 앱과 똑같이 mineru-kit 명령(전체 쪽)으로 잰다. 모델 로딩 시간도 포함된다.
        markdown = pdf_ingest.mineru_markdown(
            path, "standard" if parser == "mineru-vlm" else "basic"
        )
    markdown = clean_markdown(markdown)
    document = split_markdown(markdown, path.stem)
    return [s.heading for s in document.sections], markdown


def main(parser: str) -> None:
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(message)s")
    folder = RESULT_DIR / parser
    folder.mkdir(parents=True, exist_ok=True)
    total_seconds, total_pages, failures = 0.0, 0, 0
    stopped = ""
    for path in sorted(DATA_DIR.glob("*.pdf")):
        out = folder / f"{path.stem}.json"
        if out.exists():
            row = json.loads(out.read_text())
        else:
            document = pdfium.PdfDocument(path)
            pages = len(document)
            document.close()
            started = time.perf_counter()
            try:
                headings, markdown = run_one(parser, path)
                total, display = count_formulas(markdown)
                row = {
                    "headings": headings,
                    "formulas": total,
                    "display_formulas": display,
                    "pages": pages,
                    "seconds": round(time.perf_counter() - started, 2),
                }
                (folder / f"{path.stem}.md").write_text(markdown)
            except Exception as error:  # 한 편 실패는 기록하고 다음 편
                logger.exception("%s %s 실패", parser, path.stem)
                row = {"error": f"{type(error).__name__}: {error}"[:300], "pages": pages}
            out.write_text(json.dumps(row, ensure_ascii=False))
            logger.info("%s %s %s쪽 %s초", parser, path.stem, pages, row.get("seconds", "실패"))
        if "seconds" in row:
            total_seconds += row["seconds"]
            total_pages += row["pages"]
        else:
            failures += 1
        if failures >= 3 and total_pages == 0:
            stopped = "연속 실패로 중단"
            break
        # 100쪽 넘게 재도 기준(쪽당 5초)의 1.5배보다 느리면 통과할 수 없으니 멈춘다.
        if total_pages >= 100 and total_seconds / total_pages > SLOW_LIMIT_SECONDS * 1.5:
            stopped = "너무 느려서 중단"
            break
    peak = max(
        resource.getrusage(resource.RUSAGE_SELF).ru_maxrss,
        resource.getrusage(resource.RUSAGE_CHILDREN).ru_maxrss,
    )
    unit = 1024**3 if sys.platform == "darwin" else 1024**2
    meta = {"peak_memory_gb": round(peak / unit, 2)}
    if stopped:
        meta["stopped"] = stopped
    (folder / "_meta.json").write_text(json.dumps(meta, ensure_ascii=False))


if __name__ == "__main__":
    main(sys.argv[1])
