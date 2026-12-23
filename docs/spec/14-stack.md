## 스택 비교: 최신 버전·무료 조건·라이선스

버전은 2026-12-23 npm·PyPI·공식 저장소 기준. "무료"는 네가 혼자 쓰는 1\~3단계 기준이야.

| 자리 | 고른 것 | 버전·라이선스 | 대안과 안 고른 이유 |
| --- | --- | --- | --- |
| 화면 빌드 | Vite | 8.4.5, MIT | Next.js 16: 앱(APK·아이패드)으로 감싸기 어려움 |
| UI | React 19.3 + shadcn 4.24 (Radix) + Tailwind 4.3 | 전부 MIT | 다른 UI 키트는 Claude Code가 덜 익숙함 |
| 모바일 포장 | Capacitor 9.2.1 | MIT | React Native: 화면을 두 번 만들어야 함. Tauri 모바일: 덜 다듬어짐 |
| 원본 PDF 보기 | pdfjs-dist 6.5 | Apache-2.0 | EmbedPDF 3.9(Apache-2.0, PDFium 기반, 주석 플러그인 있음)는 2순위. pdf.js가 자료와 예제가 훨씬 많음 |
| 펜 획 다듬기 | perfect-freehand 1.2 | MIT | 직접 구현은 필압 처리가 지저분해짐 |
| 다른 앱에서 공유 받기 | @capgo/capacitor-share-target 9.0 | MPL-2.0 (고쳐 쓴 파일만 공개 의무, 그냥 쓰면 문제 없음) | send-intent 7.0은 2025-02 이후 갱신 없음 |
| 파일 고르기 | @capawesome/capacitor-file-picker 9.0 | MIT | `<input type=file>`도 되지만 아이패드에서 파일 앱 연동이 덜 매끄러움 |
| 백엔드 | FastAPI 0.168 + uvicorn 0.58 | MIT / BSD | Django는 과함 |
| 패키지 관리 | uv | MIT/Apache | pip+venv보다 느리고 잠금 파일이 약함 |
| DB | SQLite (1\~3단계) → Supabase (4단계) | Supabase 무료: DB 500MB, 월간 사용자 5만, 프로젝트 2개, 1주일 안 쓰면 일시정지 | Firebase: SQL 아님 |
| 큐 | 없음 (1\~3단계) → pgmq 1.1.5 (4단계) | Apache-2.0 | Redis: 서버 하나 더 |
| HTML 파싱 | selectolax 1.0 (lexbor 엔진) | MIT | bs4+lxml보다 25배 빠름(아래 실측). 단 1.0부터 예전 엔진은 import하면 오류라 `selectolax.lexbor`로 써야 함 |
| 텍스트 PDF | pypdfium2 5.16 기본, Docling 2.159 보조 | BSD·Apache / MIT | pdfplumber는 55배 느림. PyMuPDF는 AGPL이라 공개 시 코드 공개 의무. marker는 모델 가중치가 매출 500만 달러 미만만 무료라 제외 |
| OCR (2단계) | RapidOCR 3.10 (Docling 안에서) | Apache-2.0 | PaddleOCR: Python 3.14 맥 휠 없음. ocrmac(애플 Vision)은 맥 전용 대안 |
| LLM 실행 | Ollama | 최신 v0.40.25, MIT | Ollama가 2026-03부터 애플 실리콘에서 MLX 엔진을 씀(공식 블로그). mlx-lm 0.32는 비교 실험용, llama.cpp는 Ollama 안에 이미 들어 있음 |
| 브라우저 LLM (3단계) | WebLLM 0.2.89 | Apache-2.0 | Transformers.js 4.3(Apache-2.0)는 작은 분류·임베딩용으로 더 맞음 |
| 집 밖 연결 (3단계) | Tailscale Personal | 무료, 사용자 6명, 기기 무제한, 비상업용만 | Cloudflare Tunnel: 도메인 필요 |
| 테스트 | pytest 9.2, vitest 5.1 | MIT |  |
| 검사 | ruff 0.17.8, oxlint, gitleaks 8.30 | MIT |  |
