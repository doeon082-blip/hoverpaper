# PROGRESS

## 지금
- G1·G2·M1~M7 완료, M8·M9는 2026-12-24에 빌드·실행 확인(맥 앱, 안드로이드 에뮬레이터). M10~M16 완료. 남은 것은 아래 '사람 확인 대기'와 TODO-1·TODO-5

## 끝난 마일스톤
| M | 커밋 | 메모 |
| --- | --- | --- |
| M0 | 926d1ca | gitleaks만 미실행(TODO-1) |
| G1 | c06ba87 | 기본 파서 mineru(basic). 수식 기준 미달(TODO-5) |
| M1 | [M4] 커밋 | 보안 테스트 7개, 사용자 격리, 마이그레이션 2회 |
| M2 | [M4] 커밋 | arXiv HTML→PDF 대체, 업로드 30MB, 원본 보관 |
| M3 | [M4] 커밋 | ollama·gemini·fake, 캐시·재시도·한도·신고 |
| M4 | [M4] 커밋 | 동기화 시나리오 6개, 내보내기·가져오기, 매일 백업 |
| M5 | 28f3fbb | 정답 45개(섹션 9개), run_eval. fake로 표 생성 확인, 실제 모델은 G2에서 |
| M6 | 1dc56ba | 라이브러리·리더·원본 PDF·단어장·설정, 필기, 오프라인 대기. 점검표 M6 항목 테스트 |
| M7 | 15f2cee | Playwright 8개(시나리오 5 + 접근성 3 테마), axe 위반 0, 번들 108/181/134KB |
| M8 | [M8] 커밋 | Tauri 설정·PDF 연결·업데이트 API와 확인 버튼·스크립트. 처리 함수·설정 테스트. Rust가 없어 `tauri build` 미실행(TODO-6) |
| M9 | [M9] 커밋 | Capacitor 9.2·PDF 열기·공유 받기·debug만 http·새 APK 확인. 처리 함수·설정 테스트. SDK 없음(TODO-7) |
| M10 | [M10] 커밋 | FSRS 복습·퀴즈·논문 사이 용어 기억·준비도·학술 표현·연속 기록·검색·참고문헌 미리보기. pytest 141개, 화면 테스트 71개 |
| M11 | [M11] 커밋 | 설명 연습(글·말). 피드백마다 근거 확인, 근거 없으면 표시(fake 테스트) |
| M12 | [M12] 커밋 | 스캔 PDF·이미지 OCR(실제 RapidOCR·MinerU 확인), 다른 앱 주석 가져오기(pypdf). pytest 156개(+slow 1) |
| M13 | [M13] 커밋 | 서버가 화면 서빙, manifest·아이콘, 6자리 코드+QR, 원격 안내 문서. 맥의 Tailscale 주소로 브라우저 테스트 2개 통과(`npm run e2e:lan`) |
| M14 | [M14] 커밋 | Supabase 저장소(가짜 클라이언트로 저장소 테스트를 SQLite와 같이 통과), 로그인 토큰 확인, RLS SQL, CC가 아닌 arXiv 본문과 PDF는 저장 안 함, 화면 로그인. pytest 507개(+slow 1), 화면 테스트 123개. 실제 Supabase에는 안 붙여 봄 |
| M15 | [M15] 커밋 | `scripts/smoke.sh`, README, REPORT.md. 백엔드 커버리지 93%(507개+slow 1), 화면 123개, 브라우저 13+2+5 |
| M16 | [M16] 커밋 | 안드로이드 폰 안 모델(Gemma 4 E2B·E4B, LiteRT-LM). 순서·배터리·느린 답·와이파이·미지원·꺼짐 복구 테스트. `assembleDebug` 성공(56MB, 모델 미포함). 에뮬레이터에서 설정 화면과 깨진 파일 처리 확인. 같은 날 에뮬레이터에서 실제 모델(E2B)도 확인(아래 '사람 확인 대기'), 폰은 안 돌려 봄. 화면 테스트 151개 |

M7 뒤에 실제 화면을 눈으로 보고 고친 것: 원본 PDF 글자 층이 5% 어긋남(a1338aa), 본문 반복 문장이 머리글로 지워짐(4a11644).
사용자 요청 UX 개선 9건(c0e8416~c97dd08, `docs/ux-research.md`). E2E 8개 통과, 번들 109/184/134KB.

## G1 실측 (2026-12-23, 논문 20편 659쪽, HTML 비교 19편)
기준: 섹션 제목 90% · 블록 수식 90% · 인라인 수식 50% · 쪽당 5초. 원자료는 `backend/bench/results/g1.json`.

| 파서 | 섹션 제목 | 섹션 수 ±1 | 블록 수식 | 인라인 수식 | 쪽당 | 최대 메모리 | 통과 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| mineru (basic) | 95.5% | 89.5% | 76.7% | 43.7% | 0.83초 | 5.8GB | 아니오(수식) |
| pypdfium2 | 91.9% | 84.2% | 0% | 0% | 0.004초 | 0.03GB | 아니오(수식) |
| mineru-vlm (standard) | 95.5% | 89.5% | 76.7% | 45.4% | 1.39초 | 6.09GB | 아니오(수식) |

Docling은 재지 않음.

## G2 실측 (2026-12-23, 정답 45개·섹션 9개)
기준: JSON 98% · 근거 확인 90% · 섹션당 60초. 원자료는 `backend/bench/results/g2.json`.

| 모델 | 용어 재현율 | 정밀도 | 근거 확인 | JSON | 섹션당 | 통과 |
| --- | --- | --- | --- | --- | --- | --- |
| qwen3.5:9b | 71.1% | 33.3% | 96.0% | 100% | 32.4초 | 예(기본값) |
| gemma4:31b | 75.6% | 31.5% | 96.3% | 100% | 53.2초 | 예 |

1순위 gemma4:26b는 설치돼 있지 않아 재지 않음. 받으려면 `ollama pull gemma4:26b` 뒤 `python -m bench.g2`.

## TODO
- TODO-1 (M0): `pre-commit run --all-files`의 gitleaks-system이 `Executable gitleaks not found`로 실패. ruff 훅은 통과. 사람이 gitleaks를 설치해야 함. 그동안 git 훅은 설치하지 않고, 커밋 전에 비밀값 패턴을 직접 검색함.
- TODO-5 (G1): MinerU basic의 수식 보존이 기준에 못 미침(블록 76.7%/90%, 인라인 43.7%/50%). 섹션 분리가 가장 높아 기본값으로 둠. HTML 정답에는 표 안의 `±`·`×` 같은 기호와 행 단위로 나뉜 수식이 들어 있어 실제 손실보다 낮게 나올 수 있음(기준은 바꾸지 않음). `PDF_PARSER=mineru-vlm`(standard)도 재 봤지만 블록 76.7%로 같고 인라인 45.4%라 기준 미달이며 더 느림.
- 참고: 갱신됐다는 새 CLAUDE.md·docs/spec 파일은 이 폴더에서 확인되지 않음(파일은 처음 상태). 대화로 전달된 내용대로 진행했고 TODO-2~4(파서 기본값, G1 기준, 섹션 0개 HTML→PDF)는 G1·M2에서 반영함.
- 참고: M1~M4는 코드가 서로 물려 있어 마일스톤마다 커밋하지 못하고 한 번에 커밋함.

- TODO-6 (M8): 해결(2026-12-24). rustup 설치 후 `npm run tauri build -- --bundles app` 성공, 앱 실행·서버 동기화·서류 훑기·AI 정리 확인.
- TODO-7 (M9): 해결(2026-12-24). JDK 21(~/.hoverpaper-tools)·Android SDK 37로 `assembleDebug` 성공, 에뮬레이터에서 실행·동기화·서류 훑기 확인. 실제 폰·PDF 공유 받기는 아래 사람 확인.

## 사람 확인 대기
- M0: `bash scripts/setup-mac.sh` → `cd backend && uv run pre-commit install && uv run pre-commit run --all-files` → `npm run doctor`
- M8: 맥에서 파인더 PDF 우클릭 → 다음으로 열기 → HoverPaper → 섹션이 보이는지. 윈도우 PC에서 `scripts\build-windows.ps1 -Server http://<맥>:8000` 실행 후 같은 확인(켜진 상태에서 한 번 더). 업데이트를 쓰려면 `npm run tauri signer generate`로 키를 만들고 tauri.conf.json의 pubkey·createUpdaterArtifacts를 켜기. 맥 자동 시작은 `bash scripts/install-mac-service.sh`
- M9: APK를 폰·태블릿에 설치 → 파일 앱에서 PDF 탭 → 앱 선택 목록에 HoverPaper, 드라이브에서 공유 → HoverPaper, 크롬에서 arXiv 주소 공유, 스타일러스 필압. 설정의 '맥 서버 연결'에 맥 주소와 6자리 코드 입력
- M6: 실제 마우스·터치 화면·펜에서 설명 카드, 아래 시트, 필압과 손바닥 무시 확인
- UX: 터치 기기에서 고른 글 옆 색 버튼이 복사 메뉴와 겹치지 않는지, '내 표시'에서 이동 확인
- M12: 굿노트에서 하이라이트·펜을 그어 내보낸 PDF를 '다른 앱 필기 가져오기'로 읽어 보기(주석으로 남기는지 합치는지 확인 못 함)
- M13: 아이패드에 Tailscale 설치 → QR로 연결 → 홈 화면에 추가 → 펜슬로 밑줄(`docs/remote-access.md`). `tailscale serve` HTTPS는 안 돌려 봄.
- 읽어 주기: 맥·아이패드·안드로이드에서 실제로 소리가 나는지(한국어·영어 목소리), 고른 글 듣기
- M15: 데모 GIF 녹화 → `docs/images/demo.gif`, README의 주석 풀기. 실제 논문 한 편 읽으며 불편한 점 적기
- M14(다른 사람과 쓸 때만): Supabase 프로젝트를 만들고 SQL 편집기에서 `backend/migrations/supabase/0001_init.sql` 실행 → Authentication에서 내 계정 하나를 만들고 회원 가입 끄기 → `backend/.env`에 `APP_MODE=supabase`와 Supabase 값 4개(`.env.example` 참고), `frontend/.env.local`에 `VITE_SUPABASE_URL`·`VITE_SUPABASE_PUBLISHABLE_KEY` → `npm run build` → HTTPS가 되는 곳(Supabase와 같은 지역)에 서버 배포 → 로그인해서 논문 넣기·해설·다른 기기 동기화 확인
- M16(메모리 8GB 이상 안드로이드 폰): ① 와이파이에서 설정 → 폰 모델 켜기 → 다운로드(2.6GB) ② '폰 모델 점검'을 눌러 평균 시간(목표 10초 이내)과 형식 성공률(95% 이상) 확인 ③ 맥을 끄고 논문에서 낱말을 골라 '뜻 보기' → "폰 모델" 표시 확인. 에뮬레이터(메모리 8GB, CPU)에서는 받기 2.6GB(약 150초)·점검 형식 성공 20/20(평균 3.4초, 앱 메모리 약 2.3GB)·'뜻 보기'까지 확인함. 폰의 속도·발열은 아직. 열다가 앱이 꺼지면 다음부터는 안내 문구가 나옴.

## 재시도 횟수

사용자 요청 UX 2차(2026-12-24): 홈 '오늘 할 일', 밑줄 범례, 낱말 목록의 뜻, 단어장 찾기, 설정·복습 안내, README와 화면 사진.

사용자 요청 3차(2026-12-24): 형광펜이 겹쳐 쌓이지 않게 하고 눌러서 지우기, 메모·신고·채점도 겹치지 않게 하고 되돌리기, 체험판 저작권 확인과 고지, 폰 모델 실제 확인(긴 질문에 답을 못 하던 것을 고침).

## 다음 할 일
- M0~M16 끝. 위 '사람 확인 대기'를 사람이 확인.
- (완료) 사용자 요청: 읽어 주기(TTS), 단어장에서 누르면 발음·뜻·예문·논문 속 문장. 실제 기기 소리는 사람 확인.
