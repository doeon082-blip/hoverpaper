"""캡처·사진 이미지를 1쪽 PDF로. 뒤의 OCR·원본 보기·필기가 PDF 하나만 알면 되게 한다."""

import io

from PIL import Image, ImageOps

from app.ingest.types import BadImageError, ImageTooLargeError

MAX_PIXELS = 40_000_000  # 4천만 화소. 압축을 풀면 메모리를 다 쓰는 파일을 막는다.
_FORMATS = ("PNG", "JPEG", "WEBP")
_A4_WIDTH_INCH = 8.27


def is_image(data: bytes) -> bool:
    if data.startswith((b"\x89PNG\r\n\x1a\n", b"\xff\xd8\xff")):
        return True
    return data[:4] == b"RIFF" and data[8:12] == b"WEBP"


def image_to_pdf(data: bytes) -> bytes:
    try:
        with Image.open(io.BytesIO(data), formats=_FORMATS) as source:
            if source.width * source.height > MAX_PIXELS:
                raise ImageTooLargeError()
            # 폰 사진은 방향이 EXIF에만 있고, 투명 배경은 그대로 바꾸면 검게 된다.
            upright = ImageOps.exif_transpose(source).convert("RGBA")
        page = Image.new("RGB", upright.size, "white")
        page.paste(upright, mask=upright.getchannel("A"))
        out = io.BytesIO()
        page.save(out, "PDF", resolution=page.width / _A4_WIDTH_INCH)
    except (OSError, ValueError, Image.DecompressionBombError) as error:
        raise BadImageError() from error
    return out.getvalue()
