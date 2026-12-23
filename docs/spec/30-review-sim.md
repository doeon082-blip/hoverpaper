## 검토 시뮬레이션: 찾은 문제와 고친 내용

두 가지를 했어. (1) 샌드박스에 실제로 뼈대를 만들고 패키지를 설치·빌드해 봤고, (2) Step 0부터 8까지 Claude Code가 되는 상황을 머릿속으로 따라가며 문서끼리 모순을 찾았어. 아래는 전부 이 명세에 이미 반영한 내용이야.

### 실제로 돌려서 나온 문제

| # | 문제 | 증상 | 고친 내용 |
| --- | --- | --- | --- |
| 1 | httpx 버전 충돌 | supabase 2.34.3이 httpx <0.29를 요구해서 httpx 0.29 고정 시 설치 실패 | httpx는 고정 안 함(0.28.1로 풀림) |
| 2 | 파이썬 버전 범위 | 범위가 열려 있으면 uv가 버전별로 나눠 풀다 실패 | `requires-python = ">=3.12,<3.13"` |
| 3 | Capacitor CLI와 Node | Node 22에서 설치하면 CLI는 8.7.2, core는 9.2.1로 어긋남(CLI 9는 Node 24 이상) | 준비물을 Node 24로, `@capacitor/*` 9.2 고정 |
| 4 | TypeScript 7의 baseUrl | `error TS5102: Option 'baseUrl' has been removed`. shadcn 문서는 아직 baseUrl을 넣으라고 함 | paths만 쓰도록 CLAUDE.md에 명시 |
| 5 | Docling 무게 | 설치 해석 결과 torch까지 끌려옴 | `pdf` 선택 그룹으로 빼고 CI는 pypdfium2 폴백으로 |
| 6 | gitleaks 훅 | gitleaks가 없으면 `Executable gitleaks not found`로 커밋이 막힘 | 준비물에 `brew install gitleaks`, 훅은 gitleaks-system |
| 7 | pre-commit 버전 | 태그를 비워 두면 Claude Code가 추측해서 넣을 위험 | autoupdate로 고른 v8.30.0 / v0.17.8을 고정. ruff-check·ruff-format 훅이 실제로 통과하는 것 확인 |
| 8 | 테스트용 PDF | 외부 PDF를 커밋하면 저작권·용량 문제 | fpdf2로 텍스트 PDF와 글자 없는 PDF를 테스트가 직접 생성. pypdfium2로 각각 글자 있음·빈 문자열 확인 |

문제 없이 통과한 것: 백엔드 패키지 설치와 import(fastapi 0.168.4, supabase 2.34.3, ollama 0.6.5, google-genai 3.12.0, pyjwt 2.15.1, pypdfium2 5.16.0), 쓸 API 존재 확인(PyJWKClient, ollama `format` 인자, supabase create\_client, Gemini response\_json\_schema, pypdfium2 PdfDocument), 프론트 `tsc -b`, Vitest 1개, 마크다운·수식·sanitize·supabase-js를 넣은 `vite build`.

### 문서 검토에서 나온 문제

| # | 문제 | 왜 문제인지 | 고친 내용 |
| --- | --- | --- | --- |
| 9 | Next.js로는 APK가 안 됨 | Capacitor는 정적 파일만 감싸. Next 서버 라우트가 앱에서 안 돌아 | Vite SPA + FastAPI로 분리 |
| 10 | 폰 안 LLM 범위 모순 | 앱 섹션은 1단계, 파일 구조는 로드맵이라고 되어 있었음 | 1단계는 등급 판단만, 실행은 로드맵으로 통일(이후 M16으로 범위 안에 들어옴) |
| 11 | smoke.sh 빠짐 | Step 7과 권한 설정에는 있는데 파일 구조에 없음 | 파일 구조에 추가 |
| 12 | 옛 파일 이름 | "직접 쳐 볼 파일"이 없는 security.py, highlighter.ts를 가리킴 | arxiv\_url.py, evidence.py, highlight.ts로 수정 |
| 13 | 폰에서 http 막힘 | 안드로이드는 기본으로 평문 http를 막아서 같은 와이파이의 맥에 못 붙음 | 로컬용 빌드에만 cleartext 허용 |
| 14 | 앱 출처 CORS | 앱 안 웹뷰의 출처가 `https://localhost` / `capacitor://localhost`라서 5173만 허용하면 앱에서 전부 실패 | CORS\_ORIGINS 기본값에 추가 |
| 15 | 로컬 모드 보안 | 백엔드를 0.0.0.0으로 띄우면 같은 네트워크의 누구나 고정 사용자로 들어옴 | 127.0.0.1 밖에서는 LOCAL\_DEV\_TOKEN 필수 + 테스트 |
| 16 | 올린 PDF가 남음 | 업로드 폴더에 원본이 계속 쌓임 | 파싱 후 삭제, Step 4 테스트로 확인 |
| 17 | 같은 PDF를 두 사람이 올림 | paper\_key가 파일 해시라서, 그대로면 두 번째 사람이 첫 사람의 본문을 보게 됨 | 본문은 각자, 해설 캐시만 공유 |
| 18 | shadcn init 기본 템플릿 | 기본이 Next 템플릿이라 Vite 프로젝트가 꼬일 수 있음 | Step 0에 `-t vite` 명시 |
| 19 | Docling OCR 기본값 | 기본이 OCR 켜짐이라 텍스트 PDF도 느려지고 모델을 더 받음 | do\_ocr=False 명시 |
| 20 | PWA 설치 조건 | 브라우저 설치에는 manifest가 필요하고, 폰에서는 https가 아니면 설치가 안 됨 | Step 6에서 `frontend/public/manifest.webmanifest`와 아이콘 2개를 만들기. 폰은 앱(APK)으로 쓰고 PWA는 맥용 |
| 21 | 권한 물음에 멈춤 | 허용 목록 밖 명령이 나오면 Claude Code가 답을 기다림 | 자주 쓸 명령을 미리 허용, 실행 순서에 "가끔 화면 확인" 넣음 |
| 22 | Step 8 실패가 전체를 막음 | Android SDK·JDK 없는 맥에선 gradlew가 무조건 실패 | 마지막 Step으로 두고, 실패해도 기록만 하고 끝내게 함 |

Step 6 할 일에는 20번(manifest·아이콘)을 포함해서 읽어.

### 최종본 검토에서 찾은 문제

| # | 문제 | 고친 내용 |
| --- | --- | --- |
| 23 | Python 3.15는 OCR용 onnxruntime(맥)·paddlepaddle 휠이 없음 | 3.14로 고정, OCR은 PaddleOCR 대신 RapidOCR |
| 24 | selectolax 1.0은 예전 엔진을 import하면 오류 | `selectolax.lexbor`로 쓰도록 CLAUDE.md에 명시 |
| 25 | Docling은 첫 실행에 Hugging Face에서 모델을 받음 | 준비물에 추가, 실패 시 pypdfium2로 진행 |
| 26 | 하이라이터가 긴 섹션에서 207ms | 겹침 검사를 정렬 구간으로, 기준 50ms |
| 27 | arXiv 논문은 HTML만 받아서 원본 PDF 필기가 안 됨 | 로컬 모드에서는 arXiv PDF도 같은 속도 제한(3초에 1번)으로 함께 받아 `data/papers/`에 보관. 클라우드 모드에서는 보관 안 함 (M2) |
| 28 | 기본 스키마는 uuid, 추가 테이블은 text id | SQLite는 전부 text. Supabase 마이그레이션(M14)에서는 id·user\_id·paper\_id를 uuid로 맞춤. 컬럼 이름 일치 테스트는 타입을 빼고 이름만 비교 |
| 29 | Tauri 업데이트는 서명을 끌 수 없음, 서명 키는 .env에서 안 읽힘 | 키 생성은 사람, 환경 변수로 주입. 키 없으면 업데이트 파일 없이 빌드 |
| 30 | 윈도우 MSI는 맥에서 못 만듦 | 윈도우 빌드는 사람 확인 지점 + 스크립트 |
| 31 | 형광펜 자체는 학습 효과가 낮다는 평가 | 밑줄 → 헷갈려 → 복습·질문으로 이어지게 설계 |
| 32 | 설치 스크립트를 Claude Code가 돌리면 네 기기 설정이 바뀜 | settings.json에서 brew·winget·서비스 등록·서명 키 생성 차단, 실행은 네가 |
