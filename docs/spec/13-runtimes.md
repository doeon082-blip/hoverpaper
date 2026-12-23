## 언어와 런타임 버전

2026-12-23에 공식 저장소 태그와 패키지 저장소에서 최신 안정 버전을 확인했어. 최신과 다르게 고정한 건 이유를 적었어.

| 언어·도구 | 오늘 최신 | 고정할 버전 | 이유 | 네가 이걸로 직접 하는 일 |
| --- | --- | --- | --- | --- |
| Python | 3.15.3 | 3.14 최신 | 3.15에서도 백엔드 전체가 설치·import 되는 건 확인했어. 하지만 OCR에 쓸 onnxruntime(맥용)과 paddlepaddle에 3.15 휠이 아직 없어서 2단계 OCR에서 막혀. 3.14는 onnxruntime 맥 휠이 있음 | 거의 없음. `uv run` 명령만 침 |
| TypeScript | 7.1.2 | 7.1 | 최신 그대로. baseUrl 제거만 주의 | 화면 고칠 때 읽음 |
| Node.js | 26.15.1 (LTS “Lithium”) | 26 LTS | Capacitor CLI 9가 Node 24 이상 요구. 26에서 CLI 9.2.1 설치 확인. vitest 5도 26 지원 | `npm` 명령만 침 |
| SQL | PostgreSQL 19.0 / SQLite | 로컬은 SQLite, 4단계 Supabase는 프로젝트 기본 버전 | 1단계는 SQLite라 Postgres 버전과 무관. Supabase가 고르는 버전은 대시보드에서 확인 | 거의 없음 |
| Kotlin / Java (안드로이드) | Kotlin 2.5.0 | Capacitor 9 템플릿이 정한 버전 그대로 | 플러그인 호환 때문에 템플릿 값을 바꾸지 마. Capacitor 9는 minSdk 26, compileSdk 37 | Android Studio에서 빌드 버튼만 누름 |
| Gradle | 9.9.4 | 템플릿이 넣은 Gradle wrapper 그대로 | 같은 이유 | 없음 |
| JDK | Android Studio 내장 JDK | 내장 JDK | 따로 설치하면 버전이 꼬이기 쉬워 | 없음 |
| Swift (iPad) | Xcode 27에 포함 | Xcode 27 | Capacitor 9 iOS는 iOS 16 이상, Xcode 27 필요 | Xcode에서 팀 고르고 실행 버튼 |
| Rust | 1.100.1 | 지금은 안 씀 | 데스크톱 앱(Tauri 2.13)을 3단계에서 할 때만 | 없음 |

### 백엔드 언어를 바꿀까

결론: 백엔드는 Python, 화면은 TypeScript 그대로 가. 바꿀 이유가 숫자로 안 나와.

| 기준 | Python | TypeScript 하나로 (Node/Bun) | Go | Rust |
| --- | --- | --- | --- | --- |
| PDF·OCR·수식 | Docling, pypdfium2, RapidOCR 다 있음 | pdf.js로 글자는 뽑지만 문서 구조 분석과 OCR이 약함 | 쓸 만한 문서 분석 도구 거의 없음 | 거의 없음 |
| 로컬 LLM·평가 | ollama, mlx-lm, 평가 도구가 전부 파이썬 우선 | ollama JS 클라이언트는 있음, 평가 도구 적음 | 클라이언트만 있음 | 클라이언트만 있음 |
| 실제 병목 | 아래 실측대로 파싱 0.04초, 서버 응답 3ms. 시간 대부분이 LLM 추론(섹션당 10초 단위, 추정)이라 언어 속도 차이는 1% 미만 | 같음 | 같음 | 같음 |
| Claude Code 자율 실행 | 안정적. 이 명세의 패키지 조합을 실제로 설치·검증함 | 가능. 대신 PDF·OCR을 다시 설계해야 함 | 가능하지만 PDF 쪽을 직접 만들어야 함 | 컴파일 오류 반복으로 자율 실행 실패 위험이 제일 큼 |
| 네 학습·포트폴리오 | AI 직무·대학원에서 제일 많이 씀 | 프론트와 공유되는 장점 | 백엔드 직무엔 좋지만 AI 쪽 가치 낮음 | 학습 비용 큼 |
