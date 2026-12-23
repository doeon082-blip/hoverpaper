# HoverPaper 작업 규칙

상위 폴더(workspace)의 CLAUDE.md는 K-water 대회용이라 이 저장소에는 적용하지 않는다.

## 무엇을 만드나
논문(arXiv 링크, PDF)을 읽으면서 밑줄·펜으로 필기하고, 전문 용어와 영어 단어의 설명을 보고,
알아/헷갈려/몰라를 복습하는 개인 공부 앱. 맥 백엔드 + 맥·윈도우(Tauri)·안드로이드(Capacitor) 앱 + 아이패드 브라우저.
자세한 내용은 SPEC.md 색인과 docs/spec/의 절 파일. 다르면 절 파일이 우선. SPEC.md의 "범위 고정" 밖 기능은 만들지 않는다.

## 진행 방식
- 시작하면 PROGRESS.md를 읽고, 끝난 마일스톤은 건너뛰고 "다음에 할 일"부터 이어간다. 없으면 M0부터.
- SPEC은 통째로 읽지 않는다. SPEC.md 색인에서 현재 M 행과 "매번" 행의 docs/spec/ 파일만 읽고, 다른 절이 필요하면 그때 그 파일 하나만 연다.
- M0부터 M16까지 순서대로. M16(폰 안 모델)은 마지막이고, 실패해도 앞 마일스톤은 건드리지 않는다.
- 마일스톤 시작·완료·실패마다 PROGRESS.md를 갱신하고 커밋한다.
- 사용자에게 질문하지 않는다. 애매하면 더 단순한 쪽을 고르고 docs/decisions.md에 한 줄.
- 완료 기준 명령을 전부 통과해야 다음으로. 같은 M에서 3번 실패하면 TODO를 적고 다음 M.
- "사람" 표시가 있는 단계는 할 수 있는 데까지 하고 PROGRESS.md의 "사람 확인 대기"에 적고 넘어간다.
- 테스트를 지우거나 assert를 약하게 바꾸지 않는다. xfail/it.todo + TODO 번호만 허용.
- 테스트는 네트워크를 쓰지 않는다. arXiv·Ollama·Supabase·Gemini·Semantic Scholar·폰 모델 플러그인은 목이나 fake. Docling 테스트는 `-m slow`.
- REPORT.md는 M15에서 만들고 M16 뒤에 갱신한다.
- 절차는 스킬로: 시작·재개는 /resume, 마일스톤 끝은 /milestone-close M번호, 게이트는 /gate g1|g2, 보고서는 /report. 스킬은 절차만, 기준은 docs/spec/의 절.
- 폴더별 규칙은 backend/, frontend/, frontend/src-tauri/, frontend/android/의 CLAUDE.md. 그 폴더 안에서는 그쪽이 우선. 원본은 docs/folder-rules/에 있고, 폴더 뼈대를 만든 직후 그 자리로 복사한다(M0: backend·frontend, M8: src-tauri, M9: android).
- 파일을 고치면 훅이 린트·포맷을 돌린다. 훅이 오류를 알려 주면 그것부터 고친다. 타입 검사와 테스트는 /milestone-close에서.

## 명령
- 백엔드: cd backend && uv run pytest -q --cov=app / uv run ruff check . / uv run uvicorn app.main:app --reload
- 프론트: cd frontend && npm test -- --run / npx tsc -b / npm run build / npx playwright test
- 데스크톱: cd frontend && npm run tauri build
- 안드로이드: cd frontend && npm run build && npx cap sync android && (cd android && ./gradlew assembleDebug)
- 전체: npm run check / npm run doctor / pre-commit run --all-files

## 버전
- Python 3.14, Node 26 LTS. node -v가 26이 아니면 멈추고 PROGRESS.md에 적는다.
- httpx는 버전 고정 금지. @capacitor/*와 Capacitor 플러그인은 9.x로 맞춘다. tsconfig에 baseUrl 금지.
- selectolax는 `selectolax.lexbor`로 import. Docling은 do_ocr=False(스캔 처리 때만 켬).

## 코드 규칙
- 모든 함수에 타입 힌트, TypeScript strict. 주석은 한국어로 "무엇 + 왜".
- 의존 방향: routes → services/sync → ingest/llm/repo. 거꾸로 import 금지.
- repo의 사용자 데이터 함수는 첫 인자가 user_id.
- 동기화 테이블은 id(UUIDv7), updated_at(논리 시계), device_id, deleted_at을 갖는다. 충돌 규칙은 docs/spec/19-apps-sync.md 표 그대로.
- 사용자가 준 URL을 직접 요청하지 않는다. arXiv ID만 뽑아 서버가 주소를 만든다.
- 프론트에서 fetch는 src/lib/api.ts와 src/sync/engine.ts에서만.
- 플랫폼 분기(tauri|capacitor|web, 폰 모델 사용 여부)는 src/lib/platform.ts 한 곳에서만.
- 폰 모델 결과는 "폰 모델" 표시를 붙이고 공유 캐시에 넣지 않는다.
- shadcn 컴포넌트는 docs/spec/20-design-system.md 목록에 있는 것만.

## 보안
- .env를 읽거나 만들거나 고치지 않는다. 키 이름은 .env.example에만.
- 키·토큰을 코드·테스트·로그·커밋에 넣지 않는다.
- 계정 가입, 키 발급, 결제, 배포, 코드 서명, 설치 스크립트 실행은 하지 않는다. git push, git remote 금지.
- 클라우드 LLM은 기본 끔. 켜지는 설정을 코드에서 바꾸지 않는다.

## 커밋
- feat|fix|refactor|docs|chore|test(범위): 제목. 마일스톤 끝 커밋은 제목 끝에 [M번호].
- pre-commit이 막으면 원인을 고친다. --no-verify 금지.
