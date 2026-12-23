"""PDFium은 스레드에 안전하지 않아, 문서가 달라도 동시에 부르면 프로세스가 죽거나 깨진다.

파싱·OCR(별도 스레드)과 필기 가져오기(요청 스레드)가 겹칠 수 있어, pdfium을 부르는 곳은
모두 이 잠금 안에서 한다. 오래 걸리는 모델·OCR 계산은 잠금 밖에서 한다.
"""

import threading

PDFIUM_LOCK = threading.RLock()
