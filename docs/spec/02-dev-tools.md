## 네가 편하게 쓰는 장치

M0에서 Claude Code가 아래를 만들어. 파일 구조의 `scripts/`와 루트 `package.json`에 더해져.

| 명령 | 하는 일 |
| --- | --- |
| `bash scripts/setup-mac.sh` | Homebrew로 빠진 도구(uv, Node 26, gitleaks, rustup)를 목록으로 보여 주고, y를 누른 것만 설치. Android Studio·Ollama는 다운로드 주소만 안내 |
| `powershell scripts/setup-windows.ps1` | 같은 방식으로 winget을 써서 Node 26, Rust, Visual Studio C++ 빌드 도구 확인 |
| `npm run doctor` | Node·Python·uv·Rust·JDK·Android SDK·Ollama 실행 여부·모델 설치·.env 키·포트 비어 있는지 한 번에 점검. 빠진 게 있으면 한국어로 "이 명령을 치세요" 한 줄씩. 없어도 되는 건(예: Gemini 키) 회색 "선택" |
| `npm run dev` | 백엔드와 화면 개발 서버를 함께 띄우고, Ollama가 꺼져 있으면 알려 줌. Ctrl+C 한 번에 둘 다 종료 |
| `npm run build:mac` / `build:android` / `build:win` | 각 설치 파일을 `dist-apps/`에 모음. build:win은 윈도우에서만 |
| `npm run check` | 백엔드·프론트 테스트, 타입 검사, 린트를 한 번에 |

설치 스크립트는 네 기기 설정을 바꾸니까 Claude Code는 만들기만 하고 실행은 네가 해. 스크립트는 sudo를 쓰지 않고, 설치 전에 목록과 용량을 보여 주고 항목마다 y/n을 물어야 해(M0 완료 기준에 포함: `--dry-run`으로 목록만 출력되는지 테스트).

### .env 채우기

로컬로 혼자 쓸 땐 키가 하나도 필요 없어. `.env.example`을 `.env`로 복사만 하면 돼.

| 키 | 언제 | 어디서 |
| --- | --- | --- |
| `GEMINI_API_KEY` | 클라우드 비교를 해 볼 때만 | Google AI Studio에서 로그인 → API 키 만들기. 무료 등급은 입력이 제품 개선에 쓰여서 논문 본문을 보내기 전에 생각해 봐 |
| `SUPABASE_URL` 등 3개 | M14를 실제로 쓸 때만 | Supabase 대시보드 > Project Settings > API |
| `S2_API_KEY` | 참고문헌 요약이 자주 실패할 때만 | Semantic Scholar API 페이지에서 신청 |
| `TAURI_SIGNING_PRIVATE_KEY` | 앱 자동 업데이트를 쓸 때 | .env가 아니라 터미널 환경 변수로(Tauri 문서가 .env는 안 된다고 함). `npm run tauri signer generate -- -w ~/.tauri/hoverpaper.key`로 네가 만들고, 키 파일은 저장소 밖에 두고 잃어버리면 업데이트가 끊겨 |

### 사람 확인 지점마다 지금 할 일

| 언제 | 할 일 3줄 |
| --- | --- |
| M0 끝 | `bash scripts/setup-mac.sh` → `npm run doctor` → 빨간 줄이 없으면 그대로 두기 |
| M8 끝 | `dist-apps/`의 dmg를 열어 앱 실행 → 윈도우 PC에 저장소 복사 후 `setup-windows.ps1`, `npm run build:win` → SmartScreen에서 "추가 정보 → 실행" |
| M9 끝 | 폰·태블릿에 APK 옮기기(또는 USB 연결 후 `adb install`) → 출처 불명 앱 허용 → 설정에서 맥 주소 넣고 펜으로 밑줄 한 번 |
| M13 끝 | 아이패드 Safari에서 맥 주소 열기 → 공유 > 홈 화면에 추가 → 집 밖에서도 쓰려면 docs/remote-access.md대로 Tailscale |
| M14 끝 | 다른 사람과 쓸 때만: Supabase 프로젝트 만들기 → .env에 키 3개 → `npm run doctor` |
| M15 끝 | REPORT.md의 사람 확인 목록 보기 → 데모 GIF 녹화 → 실제 논문 한 편 읽으며 불편한 점 적기 |
