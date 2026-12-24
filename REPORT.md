# HoverPaper 보고서

2026-12-24 기준. 진행 상황의 원본은 [PROGRESS.md](PROGRESS.md), 결정 이유는 [docs/decisions.md](docs/decisions.md).

## 끝난 마일스톤

| M | 내용 |
| --- | --- |
| M0 | 모노레포 뼈대, CI, 검사 도구 (gitleaks만 TODO-1) |
| G1 | PDF 파서 실측 → MinerU basic (수식 기준 미달, TODO-5) |
| M1~M4 | 로컬 인증·SQLite, arXiv·PDF 읽기, LLM 해설(캐시·한도·신고), 동기화·내보내기·백업 |
| M5, G2 | 정답 45개 평가, 모델 실측 → `qwen3.5:9b` |
| M6~M7 | 화면(라이브러리·리더·원본 PDF 필기·단어장·설정), 브라우저 테스트 |
| M8~M9 | 맥 앱(Tauri), 안드로이드 APK(Capacitor). 빌드·실행 확인: 맥 앱, 안드로이드 에뮬레이터 |
| M10~M12 | 복습(FSRS)·퀴즈·준비도·검색, 설명 연습, 스캔 OCR·다른 앱 주석 |
| M13 | 아이패드·다른 기기(6자리 코드, QR), 원격 안내 |
| M14 | Supabase 저장소·로그인·RLS SQL·라이선스 규칙 (가짜 클라이언트로만 확인) |
| M15 | 점검 스크립트, 이 보고서 |
| M16 | 안드로이드 폰 안 모델(Gemma 4): 맥이 없을 때 낱말 뜻·쉬운 설명. 실제 모델은 에뮬레이터에서 확인, 폰은 안 돌려 봄 |

## 테스트 (2026-12-24에 돌린 결과)

| 항목 | 결과 |
| --- | --- |
| 백엔드 pytest | 507개 통과, 느린 OCR 테스트 1개(`-m slow`) 통과 |
| 백엔드 커버리지 | 93% (`uv run pytest -q --cov=app`, 기준 80%) |
| ruff · mypy(app) · tsc | 통과 |
| oxlint | 경고 4개 (shadcn 컴포넌트 파일의 Fast refresh 안내), 오류 0 |
| 화면 Vitest | 176개 통과 (그중 폰 모델 31개는 플러그인 목) |
| 서류 훑기 엔진(Rust) | 6개 통과 |
| Playwright | 13개 + 맥 IP 접속 2개 + 체험판 8개 통과, axe 위반 0 |
| 번들(gzip) | 첫 화면 117.1/120KB, 리더 194.3/200KB, PDF 보기 135.2/160KB |
| 안드로이드 `assembleDebug` | 성공, 56MB (모델 파일 미포함). 에뮬레이터에서 실행 확인, 폰 모델 점검 20/20(평균 3.4초) |
| `bash scripts/smoke.sh` | 통과 (가짜 모델·임시 폴더로 서버 켜기 → PDF 올리기 → 해설 → 내보내기 → 화면) |

## 평가

### PDF 파서 (G1, 논문 20편 659쪽)

기준: 섹션 제목 90% · 블록 수식 90% · 인라인 수식 50% · 쪽당 5초.

| 파서 | 섹션 제목 | 블록 수식 | 인라인 수식 | 쪽당 | 최대 메모리 |
| --- | --- | --- | --- | --- | --- |
| mineru (basic, 기본값) | 95.5% | 76.7% | 43.7% | 0.83초 | 5.8GB |
| mineru-vlm (standard) | 95.5% | 76.7% | 45.4% | 1.39초 | 6.09GB |
| pypdfium2 | 91.9% | 0% | 0% | 0.004초 | 0.03GB |

### 설명 모델 (G2, 정답 45개·섹션 9개)

기준: JSON 98% · 근거 확인 90% · 섹션당 60초.

| 모델 | 용어 재현율 | 정밀도 | 근거 확인 | JSON | 섹션당 |
| --- | --- | --- | --- | --- | --- |
| qwen3.5:9b (기본값) | 71.1% | 33.3% | 96.0% | 100% | 32.4초 |
| gemma4:31b | 75.6% | 31.5% | 96.3% | 100% | 53.2초 |

## 남은 TODO

- TODO-1: gitleaks 미설치라 `pre-commit run --all-files`의 gitleaks만 실패. 커밋 전 비밀값 패턴은 직접 검색했다. 설치는 사람이.
- TODO-5: MinerU의 수식 보존이 기준에 못 미침. 수식은 원본 PDF 보기로 확인한다.

## 명세와 다르게 한 것

- 색·테마: 무채색+indigo 대신 종이색+진한 초록, 테마 8개 (사용자 요청).
- 범위 밖 추가 (사용자 요청): 읽어 주기, 낱말 놀이, 단어장 인쇄, 읽기 설정, 서류 훑기(Rust), 번역·쉬운 말 정리, 체험판, GitHub 공개 저장소와 Pages 배포.
- 기본 모델은 `qwen3.5:9b` (1순위 gemma4:26b는 설치돼 있지 않아 재지 않음).
- 다른 기기 인증은 `LOCAL_DEV_TOKEN` 대신 6자리 코드로 만든 기기 토큰.
- 퀴즈·설명 연습·설정은 별도 화면 대신 복습 화면, 리더, 설정 Sheet 안에.
- 다음 복습일은 저장하지 않고 복습 기록에서 다시 계산.
- uv 0.11(명세 0.14), pypdf 7.2(명세 7.4, mineru 의존성).
- 폰 모델 파일은 최신판이 아니라 litertlm 0.10.0(플러그인이 쓰는 판)과 짝인 버전. 메모리 기준은 E2B 8GB(명세에는 E4B 12GB만 있음). 2048토큰으로 연다(1024면 긴 질문에 답을 못 함).

## 파일 구조에 없는 파일

| 파일 | 이유 |
| --- | --- |
| `.github/workflows/demo.yml`, `frontend/src/lib/demo/`, `playwright.demo.config.ts`, `e2e-demo/`, `docs/demo.md` | 서버 없는 공개 체험판 |
| `.gitleaks.toml` | 비밀값 검사 설정 |
| `docs/starter-kit.md`, `docs/ux-research.md` | 시작 안내 원문, UX 조사 기록 |
| `package.json`, `scripts/check.mjs`·`dev.mjs`·`doctor.mjs`·`build-apps.mjs`·`setup-*` | 명령 하나로 확인·실행·설치·앱 빌드 |
| `backend/bench/` | G1·G2 실측 도구와 결과 |
| `app/security.py`, `serve.py`, `webapp.py` | 네트워크 규칙, 듣는 주소 전환, 빌드 화면 서빙 |
| `app/routes/devices.py`·`export.py`·`translate.py`·`updates.py` | 라우트를 책임별로 나눔 |
| `app/services/backup.py`·`import_marks.py`·`readiness.py`·`references.py`·`search.py`·`translate.py`·`updates.py` | 백업, 주석 가져오기, 준비도, 참고문헌, 검색, 번역·정리, 앱 업데이트 |
| `app/ingest/image.py`·`markdown_sections.py`·`pdfium_lock.py` | 이미지→PDF, 파서 공용 섹션 나누기, pdfium 동시 호출 잠금 |
| `prompts/tidy.v2.md`, `translate.v1.md` | 번역·정리 프롬프트 |
| `android/.../DeviceMemoryPlugin.java`, `src/lib/native/llm.ts`, `src/lib/phone/`, `PhoneModelSettings.tsx` | 폰 안 모델: 메모리 확인, 플러그인 호출, 규칙·프롬프트·받기, 설정 화면 |
| `tests/fake_supabase.py` | 실제 Supabase 없이 저장소를 검사하는 가짜 클라이언트 |
| `frontend/scan-core/`, `src/lib/scan/` | 서류 훑기 Rust 엔진과 결과물(wasm) |
| `src/components/`의 ExplainPractice·ImportMarks·Legend·MyMarks·NativeBridge·ReferenceDialog·SearchBox·SelectionBar·SettingsSheet·SpeakButton·SpeakSelection·StudyAids·TermCard·TermMark·Tidy·TodayPanel·Translation·WholePaper | 기능별 화면 조각 (TermPopover 대신 TermCard·TermMark) |
| `src/pages/PlayPage`·`ScanPage`·`LoginPage`·`ReportPage`, `src/hooks/`의 추가 훅 | 놀이·서류 훑기·로그인 화면, 상태 로직 분리 |
| `src/lib/`의 나머지, `src/pdf/words·path·textLayer·tools`, `src/sync/status·uploads·events` | 순수 함수와 상태를 파일별 책임으로 나눔 |

## 사람 확인 목록

자세한 순서는 [PROGRESS.md의 "사람 확인 대기"](PROGRESS.md).

- [ ] 윈도우 PC에서 `scripts\build-windows.ps1` 빌드·실행
- [ ] 안드로이드 폰·태블릿에 APK 설치, PDF 공유 받기
- [ ] 폰 안 모델: 받기 → 점검 → 맥 없이 '뜻 보기'
- [ ] 펜 필압·손바닥 무시 (아이패드·태블릿)
- [ ] 아이패드 + Tailscale 접속
- [ ] 실제 기기에서 읽어 주기 소리
- [ ] 굿노트에서 내보낸 PDF 주석 가져오기
- [ ] (다른 사람과 쓸 때만) Supabase 프로젝트·키·배포
- [x] 데모 GIF (`docs/images/demo.gif`, 체험판 예시 글)
