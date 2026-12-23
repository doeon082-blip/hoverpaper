## 확정 기본값

Claude Code가 고민할 여지가 없게 여기서 다 정했어. 버전은 2026-12-23에 npm·PyPI에서 확인한 최신값이고, 설치 뒤 `uv.lock`과 `package-lock.json`을 커밋해서 고정해.

| 항목 | 값 |
| --- | --- |
| 저장소 폴더 | `hoverpaper/` (파일 구조 섹션 참고) |
| 포트 | 백엔드 8000, 프론트 개발 서버 5173, Ollama 11434 |
| Python | 3.14 (`requires-python = ">=3.14,<3.15"`), uv 0.14 |
| Node.js | 26 LTS |
| 백엔드 패키지 | fastapi 0.168, uvicorn\[standard\] 0.58, pydantic 2.14, pydantic-settings, httpx(고정 안 함), selectolax 1.0, pypdfium2 5.16, pypdf 7.4, ollama 0.6.5, google-genai 3.12, pyjwt\[crypto\] 2.15, python-multipart, supabase 2.34(M14). 그룹 pdf: docling 2.159. 그룹 ocr: rapidocr 3.10 + onnxruntime |
| 백엔드 개발 패키지 | pytest 9.2, pytest-asyncio, pytest-cov, respx, fpdf2(테스트 PDF 생성), ruff 0.17.8, mypy, pre-commit |
| 프론트 초기화 | `npm create vite@latest frontend -- --template react-ts` (Vite 8.4, React 19.3, TypeScript 7.1) |
| 프론트 패키지 | react-router-dom 7, @tanstack/react-query 5, react-markdown 10, remark-math, remark-gfm, rehype-katex, katex 0.19, rehype-sanitize, pdfjs-dist 6.5, perfect-freehand 1.2, dexie 4.4, vaul, tailwindcss 4.3 + @tailwindcss/vite, @supabase/supabase-js 2.121(M14) |
| 앱 패키지 | @capacitor/core·android·app·filesystem 9.x, @capgo/capacitor-share-target 9.0, @capawesome/capacitor-file-picker 9.0, @tauri-apps/api 2.13, @tauri-apps/plugin-dialog 2.9, @tauri-apps/plugin-fs 2.8 |
| 프론트 개발 패키지 | @capacitor/cli 9.2, @tauri-apps/cli 2.13, vitest 5.1, @testing-library/react, @playwright/test, @axe-core/playwright, oxlint |
| 디자인 시스템 | shadcn 4.24 (`npx shadcn@latest init -t vite`), 아이콘 lucide |
| 경로 별칭 | `@/*` → `./src/*`, `paths`만 |
| 기본 LLM | Ollama `gemma4:26b`, temperature 0.2, 제한 시간 120초, 설명 난이도 기본 normal. 클라우드 LLM 기본 끔 |
| 섹션 분석 한도 | 용어 최대 12개, 학술 표현 최대 5개, 입력 12,000자 넘으면 나눠 호출 |
| 하루 LLM 호출 상한 | 200번 (`DAILY_LLM_LIMIT`) |
| arXiv 요청 | 3초에 1번, 동시 1개, 제한 10초, 최대 15MB |
| PDF 업로드 | 30MB 이하, `%PDF-`로 시작. 로컬 모드는 원본 보관 |
| 동기화 | 30초마다 + 앱이 앞으로 올 때 + 쓰기 후 2초. 한 번에 최대 500건 |
| 복습 간격 | 1·3·7·14·30일. again이면 처음으로, hard면 같은 간격 |
| 네이밍 | Python snake\_case, TS camelCase, 컴포넌트 PascalCase, DB·JSON snake\_case |
| 포맷·검사 | ruff(줄 100), mypy strict(app/), oxlint, `npx tsc -b` |
| CI 액션 | actions/checkout@v7, astral-sh/setup-uv@v10, actions/setup-node@v7, gitleaks/gitleaks-action@v3 |

환경 변수는 이것만 써.

| 파일 | 변수 | 기본값 |
| --- | --- | --- |
| backend/.env | `APP_MODE` | `local` (또는 `supabase`) |
| backend/.env | `LLM_PROVIDER` | `ollama` (또는 `fake`, `gemini`) |
| backend/.env | `OLLAMA_BASE_URL`, `OLLAMA_MODEL` | `http://localhost:11434`, `gemma4:26b` |
| backend/.env | `GEMINI_API_KEY`, `GEMINI_MODEL` | 빈 값, `gemini-2.5-flash-lite` |
| backend/.env | `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_PUBLISHABLE_KEY` | 빈 값 |
| backend/.env | `ALLOWED_EMAIL` | 빈 값 (supabase 모드에서 필수) |
| backend/.env | `LOCAL_DEV_TOKEN` | 빈 값. 채우면 로컬 모드에서도 같은 와이파이의 폰 앱이 이 토큰으로 접속 가능. 비어 있으면 127.0.0.1만 허용 |
| backend/.env | `HOST`, `CORS_ORIGINS` | `127.0.0.1`, `http://localhost:5173,https://localhost,capacitor://localhost` |
| backend/.env | `DAILY_LLM_LIMIT`, `SQLITE_PATH`, `UPLOAD_DIR` | `200`, `data/local.db`, `data/uploads` |
| frontend/.env.local | `VITE_APP_MODE`, `VITE_API_BASE_URL` | `local`, `http://localhost:8000` |
| frontend/.env.local | `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`, `VITE_LOCAL_DEV_TOKEN` | 빈 값 |

프론트의 `VITE_` 변수는 앱 파일 안에 그대로 들어가서 누구나 볼 수 있어. 그래서 공개해도 되는 값만 넣고, `VITE_LOCAL_DEV_TOKEN`은 내 폰에 넣을 개인 빌드에만 써. Capacitor가 만드는 앱의 origin(`https://localhost`, `capacitor://localhost`)은 Capacitor 기본값이고, Step 8에서 공식 문서로 다시 확인해.

`APP_MODE=supabase`인데 Supabase 값이 비어 있으면 서버는 시작하지 않고 빠진 변수 이름을 출력해. 값을 추측해서 채우지 않아.
