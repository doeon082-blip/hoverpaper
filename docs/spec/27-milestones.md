## 마일스톤 M0\~M15: 처음부터 끝까지

이 명세와 시작 프롬프트 하나로 로드맵 전체를 끝까지 만들어. 순서는 의존 관계 순이라 바꾸지 마. "사람"이 붙은 곳은 Claude Code가 할 수 있는 데까지 하고 PROGRESS.md의 "사람 확인 대기"에 적은 뒤 다음 마일스톤으로 넘어가. 기다리지 않아.

문서 다른 곳에 남은 “Step” 표기는 이렇게 읽어: Step 0\~6은 M0\~M6, Step 7은 M15, Step 8은 M9. 검토 시뮬레이션 표의 Node 24·Python 3.12는 그때 기록이고, 지금 기준은 Node 26·Python 3.14야.

마일스톤은 이 표의 M0\~M15에 아래 “M16 폰 안 모델”을 더해 모두 17개야. M8·M9에는 “PDF 열기 연결”도 들어가. 필요한 패키지: M8에 Rust 크레이트 tauri-plugin-single-instance, M16에 @capgo/capacitor-llm 9.0, @capacitor/network 9.0, @capacitor/device 9.0.

실행 순서는 M0 → G1 → M1 \~ M5 → G2 → M6 \~ M16. G1·G2는 "시작 전에 고정한 결정" 섹션에 있어. 백엔드 그룹 pdf에 mineru 4.4.6을 더해.

| M | 할 일 | 완료 기준 (전부 통과) | 사람 |
| --- | --- | --- | --- |
| 0 뼈대 | 폴더 구조, uv(Python 3.14), Vite react-ts, Tailwind 4, `npx shadcn@latest init -t vite`, pytest·pytest-asyncio·pytest-cov·respx, vitest, Playwright, pre-commit, CI, PROGRESS.md 틀 | `uv run pytest` · `npm test -- --run` · `npm run build` · `npx playwright --version` · `pre-commit run --all-files` |  |
| 1 기반 | config, 기기 토큰 인증(로컬), Repository Protocol + SQLite, 마이그레이션, /health, 클라우드 LLM 기본 끔 | 사용자 격리 테스트 · 토큰 없이 127.0.0.1 외 거부 · 마이그레이션 두 번 실행해도 같은 결과 |  |
| 2 입력 | arXiv URL·클라이언트·HTML 파서(selectolax lexbor), 텍스트 PDF(pypdfium2, Docling 선택), PDF 원본 보관(로컬), fixture | URL 표 테스트 · HTML fixture 섹션 3개 이상 · 텍스트 PDF 섹션 분리 · 스캔 PDF는 `PDF_NO_TEXT` · 15쪽 PDF 1초 안 |  |
| 3 LLM | 프롬프트 파일(난이도·학술 표현 포함), ollama/fake/gemini, 근거 검증, 캐시(모델·프롬프트 버전·난이도), llm\_calls, 한도 | 캐시 적중 시 LLM 0회 · 난이도 바뀌면 미스 · JSON 깨지면 1번 재요청 후 기록 · Ollama 꺼져 있으면 503과 문구 |  |
| 4 API·동기화 서버 | 라우트 전부, /sync/push·/sync/pull, 충돌 규칙, 논리 시계 | API 표의 정상·실패 케이스 · 동기화 시나리오 테스트 6개(아래) · 응답 시간 기준 |  |
| 5 평가 | gold.jsonl 45개, run\_eval | fake로 실행해 표 생성. Ollama 있으면 실제 모델로도 |  |
| 6 화면 | 디자인 토큰, 라이브러리·리더·원본 PDF(pdf.js)·단어장·설정, 형광펜·펜·지우개·메모·실행 취소, 펜 밑줄 → 자동 헷갈려, 이어 읽기, 난이도, 첫 실행 안내, 단축키, 오프라인 보낼 목록(Dexie)과 동기화 표시 | 하이라이터 테스트(수식·코드 보호, 5만 자·용어 40개 50ms 이하) · 펜 획 좌표 변환 테스트 · 동기화 클라이언트 테스트 · 점검표의 M6 항목 · `tsc -b` 0개 |  |
| 7 E2E·품질 | Playwright 시나리오(첫 사용, 논문 등록 → 분석 → 알아, 펜 밑줄, 오프라인 후 재연결, 두 브라우저 동기화), axe-core, 번들 크기 검사 | 시나리오 전부 통과 · axe 위반 0 · 번들 기준 이하 |  |
| 8 데스크톱 앱 | Tauri 2 설정, 파일 열기·끌어다 놓기, 맥 `.app`·`.dmg` 빌드, `scripts/build-windows.ps1`, `scripts/install-mac-service.sh` | `npm run tauri build`로 dmg 생성 또는 Rust 미설치로 못 했다고 기록 | 윈도우 PC에서 스크립트 실행해 exe·msi 만들고 설치 확인 |
| 9 안드로이드 앱 | Capacitor 9, 공유 받기, 파일 고르기, 로컬용 http 허용 빌드, APK | `./gradlew assembleDebug` 성공 또는 SDK 없음 기록 | 폰·태블릿에 설치, 스타일러스 필압·공유 버튼 확인 |
| 10 공부 1 | 복습 카드(FSRS, py-fsrs 6.3), 퀴즈, 논문 사이 용어 기억, 읽기 준비도, 학술 영어 표현, 연속 학습 기록 | 복습 간격 계산 테스트 · 두 논문에 같은 용어 넣으면 알림 · 준비도 계산 테스트 · 퀴즈 오답 보기가 정답과 안 겹침 |  |
| 11 공부 2 | 설명 연습 모드(글, 말은 브라우저 음성 인식이 되는 기기만) | 피드백마다 근거 문장 있음(fake) · 근거 없는 피드백은 표시 |  |
| 12 OCR·가져오기 | 스캔 PDF·이미지 OCR(Docling + RapidOCR), 다른 앱 주석 가져오기(pypdf) | 글자 넣은 이미지 PDF에서 글자 추출 · 하이라이트·펜 주석 PDF 가져오기 테스트 |  |
| 13 아이패드·원격 | FastAPI가 빌드된 화면을 직접 서빙, manifest, Tailscale 안내 문서 | 맥 IP로 브라우저 접속 테스트(Playwright) | 아이패드 Safari에서 펜슬 확인, Tailscale 설치 |
| 14 다른 사람용 | Supabase repo·JWT·RLS SQL·공유 캐시·라이선스 규칙 | Supabase repo는 목 클라이언트로 같은 테스트 통과 | Supabase 프로젝트·키 |
| 15 마무리 | 스모크, README, REPORT.md, 데모 GIF 자리 | `scripts/smoke.sh` 통과 · 커버리지 backend 80% 이상 | GIF 녹화 |
