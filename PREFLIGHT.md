# 시작 전 점검 (PREFLIGHT)

Claude Code가 대신할 수 없는 것들이야. 굵은 글씨 3개만 끝나면 나머지는 없어도 로컬 모드로 끝까지 돌아가.

- [ ] **맥에 Claude Code 설치, 로그인**
- [ ] **Node.js 26 LTS 설치** (`node -v`가 v26으로 시작해야 해. 아니면 Claude Code가 M0에서 멈추고 PROGRESS.md에 적어)
- [ ] **이 hoverpaper 폴더를 원하는 곳에 통째로 복사** (숨김 폴더 `.claude/` 포함. Finder에서 안 보이면 Cmd+Shift+.)
- [ ] Ollama 설치 후 `ollama pull gemma4:26b` (약 16~19GB라 먼저 걸어 둬). 비교용 `qwen3.5:9b`, `gemma4:31b`는 선택
- [ ] uv, git, gitleaks(`brew install gitleaks`), Rust(rustup, 데스크톱 앱용), Android Studio 2026.1.4 이상(안드로이드 앱용). M0이 만드는 `scripts/setup-mac.sh`가 빠진 것을 목록으로 보여 주니 그때 해도 돼
- [ ] 인터넷: M0 직후 G1 실측이 arXiv 논문 20편을 받고, Docling·MinerU가 처음에 Hugging Face에서 모델을 받아
- [ ] macOS 14 이상 (MinerU 조건. 아니면 G1이 다음 파서로 자동 전환)
- [ ] (선택) Gemini API 키, Supabase 프로젝트, Semantic Scholar 키: 없으면 그 기능만 건너뜀
- [ ] (선택) 앱 자동 업데이트 서명 키: `npm run tauri signer generate -- -w ~/.tauri/hoverpaper.key`를 네가 직접. 없으면 업데이트 파일 없이 빌드
- [ ] 원격 저장소는 연결하지 마 (git push는 사람이 하는 일)

시작

```
cd hoverpaper
git init && git add -A && git commit -m "docs: 명세 추가"
claude
```

그다음 START_PROMPT.txt 한 줄을 붙여 넣어. Claude Code는 SPEC 전체가 아니라 색인과 지금 마일스톤의 절만 읽어. 멈추면 같은 폴더에서 `claude --continue`, 또는 새로 `claude`를 열고 같은 프롬프트를 다시 넣으면 PROGRESS.md를 보고 이어 가.

처음 30분은 가끔 화면을 봐. 허용 목록 밖 명령이 나오면 Claude Code가 허락을 기다려.

사람 확인 지점 (Claude Code는 기다리지 않고 PROGRESS.md "사람 확인 대기"에 적고 넘어가)

| 언제 | 할 일 |
| --- | --- |
| M0 끝 | `bash scripts/setup-mac.sh` → `npm run doctor` → 빨간 줄 없으면 끝 |
| M8 끝 | dmg 열어 실행 → 윈도우 PC에서 `setup-windows.ps1`, `npm run build:win` |
| M9 끝 | APK를 폰·태블릿에 설치 → 맥 주소 넣고 펜으로 밑줄 한 번 |
| M13 끝 | 아이패드 Safari에서 맥 주소 열기 → 홈 화면에 추가 |
| M14 끝 | 다른 사람과 쓸 때만 Supabase 키 3개 |
| M15 끝 | REPORT.md의 확인 목록 보기, 실제 논문 한 편 읽어 보기 |
| M16 끝 | 와이파이에서 폰 모델 켜기 → "폰 모델 점검" 숫자 확인 |
