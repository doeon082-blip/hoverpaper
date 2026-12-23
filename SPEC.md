# HoverPaper SPEC v2 (Claude Code용)

Dec 23, 2026 · @김도언

파일 묶음(hoverpaper 폴더)에서는 SPEC.md가 바로 아래 색인이고, 본문은 docs/spec/에 절별 파일로 나뉘어 있어. Claude Code는 매번 색인과 지금 마일스톤의 절만 읽어서 긴 실행에서도 컨텍스트를 덜 써. 따로 내보낸 파일 묶음(hoverpaper-spec 폴더)이 있으면 그 안의 hoverpaper 폴더를 통째로 복사하는 게 제일 쉬워. 배경과 일정은 [HoverPaper 시작 계획](https://claude.ai/artifact/GDSzmVKJsD6Db2y5GfULaL)에 있어.

## 읽는 법: 목차와 마일스톤 색인

Claude Code는 이 명세를 통째로 읽지 않아. 시작하거나 다시 시작할 때 CLAUDE.md와 PROGRESS.md는 전부 읽고, SPEC은 이 색인만 읽어. 그다음 아래 마일스톤 표에서 지금 할 M의 행과 "매번" 행에 있는 파일만 열어. 다른 절이 필요해지면 그때 그 파일 하나만 열어.

파일 묶음에서는 SPEC.md가 이 색인이고, 본문은 `docs/spec/`에 절마다 파일 하나로 나뉘어 있어. 묶음 없이 이 문서 전체를 SPEC.md로 쓸 때는 파일 이름 대신 절 제목으로 찾아.

마일스톤별로 읽을 파일

| 언제 | 읽을 파일 (`docs/spec/`) |
| --- | --- |
| 매번 | 27-milestones, 05-scope, 16-defaults, 21-file-tree, 22-deps, 27f-risks, 27g-tests, 27h-commits |
| 재개할 때 | 27e-resume |
| M0 | 02-dev-tools, 09-preflight, 13-runtimes, 14-stack, 25-fixtures |
| G1 | 26-fixed-decisions |
| M1 | 24-schema, 23-api, 19-apps-sync(다른 기기 접속 보안), 10-design-changes |
| M2 | 26-fixed-decisions, 25-fixtures, 23-api |
| M3 | 12-llm, 03-learning, 11-limits, 27a-ops-features |
| M4 | 23-api, 24-schema, 19-apps-sync, 27d-sync-tests, 27a-ops-features |
| M5 | 12-llm, 26-fixed-decisions |
| G2 | 26-fixed-decisions, 12-llm |
| M6 | 20-design-system, 07-ux-checklist, 03-learning, 19-apps-sync, 06-competitors, 27a-ops-features |
| M7 | 07-ux-checklist, 20-design-system |
| M8 | 19-apps-sync, 27a-ops-features, 27b-pdf-open-with |
| M9 | 19-apps-sync, 27a-ops-features, 27b-pdf-open-with |
| M10 | 03-learning, 18-roadmap-study, 27a-ops-features |
| M11 | 03-learning, 18-roadmap-study |
| M12 | 26-fixed-decisions, 17-roadmap-inputs, 19-apps-sync |
| M13 | 19-apps-sync |
| M14 | 04-priority, 24-schema, 11-limits |
| M15 | 27i-report, 27j-run-order, 15-measurements |
| M16 | 27c-m16-phone-model |
| 거의 안 읽음 | 01-quickstart, 08-one-day, 28-config-files(묶음의 설정 파일이 빠졌을 때만), 27k-honest-limits, 29-request-checklist, 30-review-sim, 31-unverified |

절 목록

| 파일 | 절 |
| --- | --- |
| 01-quickstart | 5분 시작 가이드 |
| 02-dev-tools | 네가 편하게 쓰는 장치 |
| 03-learning | 학습 효과 설계 원칙 |
| 04-priority | 우선순위: 내 논문 공부용이 먼저 |
| 05-scope | 범위 고정 |
| 06-competitors | 차별 기능과 비슷한 앱 비교 |
| 07-ux-checklist | 사용자 친화 점검표 |
| 08-one-day | 하루 안에 되는지 |
| 09-preflight | 실행 전에 네가 할 일 |
| 10-design-changes | 원래 명세에서 바뀐 설계 결정 |
| 11-limits | 한계와 불편한 점, 개선 방법 |
| 12-llm | LLM 선정안 |
| 13-runtimes | 언어와 런타임 버전 |
| 14-stack | 스택 비교: 최신 버전·무료 조건·라이선스 |
| 15-measurements | 실측 결과 |
| 16-defaults | 확정 기본값 |
| 17-roadmap-inputs | 로드맵: 입력 형식 넓히기 |
| 18-roadmap-study | 로드맵: 공부에 도움 되는 기능 |
| 19-apps-sync | 앱 포장과 기기 연동 (동기화, 펜, 가져오기, 다른 기기 접속 보안) |
| 20-design-system | 디자인 시스템과 화면 목록 |
| 21-file-tree | 파일 구조 |
| 22-deps | 의존 방향 |
| 23-api | API와 핵심 시그니처 |
| 24-schema | 스키마 v2 |
| 25-fixtures | 샘플 논문과 테스트 자료 |
| 26-fixed-decisions | 시작 전에 고정한 결정 (파서·OCR·모델·지원 형식, G1, G2) |
| 27-milestones | 마일스톤 표 (M0\~M15, 실행 순서 메모) |
| 27a-ops-features | 운영 기능 7개 |
| 27b-pdf-open-with | PDF 열기 연결 |
| 27c-m16-phone-model | M16 폰 안 모델 |
| 27d-sync-tests | 동기화 시나리오 테스트 6개 |
| 27e-resume | 끊겨도 이어 가기 |
| 27f-risks | 미리 계산한 위험과 자동 대응 |
| 27g-tests | 테스트 체계 |
| 27h-commits | 커밋 |
| 27i-report | 끝났을 때 REPORT.md |
| 27j-run-order | 실행 순서 |
| 27k-honest-limits | 솔직한 한계 |
| 28-config-files | CLAUDE.md와 설정 파일 전문 |
| 29-request-checklist | 요청 대조표 |
| 30-review-sim | 검토 시뮬레이션 |
| 31-unverified | 확인 못 한 것 |
