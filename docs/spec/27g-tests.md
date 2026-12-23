### 테스트 체계

| 층 | 도구 | 범위 | 기준 |
| --- | --- | --- | --- |
| 백엔드 단위·API | pytest 9.2, pytest-asyncio, respx, pytest-cov | 모든 모듈. 네트워크 없음 | 커버리지 80% 이상(M15에서 확인) |
| 프론트 단위·컴포넌트 | Vitest 5.1, Testing Library | 하이라이터, 펜 좌표, 동기화 클라이언트, 화면 상태 | 핵심 순수 함수 100% |
| E2E | Playwright | M7 시나리오. 백엔드는 fake LLM으로 | 전부 통과 |
| 접근성 | axe-core (Playwright 안) | 주요 화면 4개 | 위반 0 |
| CI | GitHub Actions | 매 커밋: 백엔드·프론트·E2E. 앱 빌드는 수동 | 로컬에서도 같은 명령으로 통과 |
