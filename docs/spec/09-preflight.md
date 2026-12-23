## 실행 전에 네가 할 일

아래는 Claude Code가 대신할 수 없는 것들이야. 이것만 끝나면 나머지는 묻지 않고 끝까지 가. 하나도 안 해도 로컬 모드로는 끝까지 돌아가.

- [ ] **Ollama 설치와 모델 받기:** `ollama pull gemma4:26b` (기본 모델). 비교용으로 `gemma4:31b`, `qwen3.5:9b`도 받아 두면 좋아. 용량은 각각 약 16\~19GB, 19\~20GB, 6.6\~7.6GB야([Ollama gemma4 태그](https://ollama.com/library/gemma4/tags)). 다른 모델을 쓰려면 `.env`의 `OLLAMA_MODEL`만 바꿔.
- [ ] **도구 설치:** Python 3.14는 uv가 알아서 받음, uv, Node.js 26 LTS, git, gitleaks(`brew install gitleaks`), Rust(rustup, 데스크톱 앱용), Android Studio 2026.1.4 이상(안드로이드 앱용). Docling은 처음 한 번 실행할 때 Hugging Face에서 모델을 받으니 인터넷이 되는 곳에서. 윈도우 PC에는 나중에 Node 26, Rust, Visual Studio C++ 빌드 도구(Tauri 윈도우 빌드에 필요).
- [ ] **빈 폴더 만들고 파일 넣기:** `hoverpaper/` 폴더에 이 문서를 `SPEC.md`로, 아래 “CLAUDE.md와 설정 파일 전문”의 파일들을 같은 경로로 저장하고(파일 묶음이 있으면 폴더째 복사) `git init`.
- [ ] **(선택) Supabase 프로젝트:** 만들고 이메일로 내 계정 1개 가입 후 “Allow new users to sign up” 끄기. Project URL, publishable(anon) 키, service role 키를 메모해 둬. 없으면 로컬 모드(SQLite)로 돌아가.
- [ ] **(선택) Gemini API 키:** 없으면 Gemini 비교는 건너뛰어.
- [ ] **Claude Code 권한:** 아래 `.claude/settings.json`을 그대로 쓰면 돼. 허용 목록 밖 명령은 매번 물어보니까 첫 30분은 화면을 가끔 봐.

`.env` 값은 Claude Code가 만든 `.env.example`을 복사해서 네가 채워. 비어 있어도 로컬 모드로 돌아가고, 나중에 채우면 코드 수정 없이 Supabase 모드로 바뀌어.

### 키가 없을 때의 로컬 모드

| 빠진 것 | 대신 쓰는 것 |
| --- | --- |
| Supabase | `APP_MODE=local`: SQLite 파일(`backend/data/local.db`)에 같은 테이블 구조로 저장. 로그인은 고정 개발 사용자 하나, 127.0.0.1에서만 허용 |
| Ollama가 안 켜져 있음 | `LLM_PROVIDER=fake`: 테스트용 고정 JSON을 돌려주는 가짜 모델. 화면에 "가짜 분석" 표시 |
| 인터넷 / arXiv 접속 | 저장해 둔 샘플 HTML(`backend/tests/fixtures/`)로 테스트. 실제 요청 테스트는 `-m network` 표시로 분리 |
| Gemini 키 | Gemini 클라이언트는 만들기만 하고 테스트는 건너뜀 |
