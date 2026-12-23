## 파일 구조

모노레포 하나. 각 파일 옆 한 줄이 그 파일의 책임이고, 책임 밖 코드는 넣지 않아. 여기 없는 파일을 만들 때는 REPORT.md에 이유를 한 줄 남겨.

```
hoverpaper/
├─ CLAUDE.md                     # 매 세션 읽는 규칙
├─ SPEC.md                       # 색인(목차·마일스톤 색인). 본문은 docs/spec/. 수정 금지
├─ PROGRESS.md                   # 지금 M, 끝난 M, TODO, 사람 확인 대기, 다음 할 일
├─ REPORT.md                     # M15에서 완성
├─ README.md
├─ .gitignore                    # .env*, data/, node_modules, .venv, target/, android/app/build
├─ .pre-commit-config.yaml
├─ .claude/settings.json
├─ .github/workflows/ci.yml      # backend + frontend + e2e
├─ docs/
│  ├─ spec/                      # 명세 본문, 절마다 파일 하나. 수정 금지
│  ├─ folder-rules/              # 폴더별 CLAUDE.md 원본
│  ├─ decisions.md
│  └─ remote-access.md           # Tailscale로 집 밖에서 연결하는 법 (M13)
├─ scripts/
│  ├─ smoke.sh                   # 로컬 모드 기동 → 논문 1편 → 분석 → 종료
│  ├─ check-bundle.mjs           # 번들 크기 기준 검사
│  ├─ install-mac-service.sh     # 백엔드 launchd 등록 (네가 실행)
│  └─ build-windows.ps1          # 윈도우 PC에서 exe·msi 빌드 (네가 실행)
│
├─ backend/
│  ├─ pyproject.toml             # requires-python ">=3.14,<3.15", 그룹: dev, pdf(docling), ocr
│  ├─ .env.example
│  ├─ prompts/
│  │  ├─ analyze_section.v1.md   # 변수: level(easy|normal|deep). 학술 표현도 같이 뽑음
│  │  ├─ paper_concepts.v1.md    # 읽기 준비도용 핵심 개념
│  │  └─ explain_feedback.v1.md  # 설명 연습 피드백
│  ├─ migrations/sqlite/*.sql, migrations/supabase/*.sql
│  ├─ app/
│  │  ├─ main.py                 # 라우터 등록, CORS, 빌드된 화면 서빙(M13)
│  │  ├─ config.py, deps.py, models.py
│  │  ├─ auth/local.py           # 기기 토큰
│  │  ├─ auth/supabase_jwt.py    # M14
│  │  ├─ ingest/types.py, arxiv_url.py, arxiv_client.py, arxiv_html.py
│  │  ├─ ingest/pdf.py           # 텍스트 PDF (pypdfium2, Docling 선택)
│  │  ├─ ingest/ocr.py           # M12 스캔·이미지
│  │  ├─ ingest/pdf_annots.py    # M12 다른 앱 주석 읽기 (pypdf)
│  │  ├─ llm/base.py, ollama_provider.py, gemini_provider.py, fake_provider.py, prompts.py
│  │  ├─ services/papers.py, analyze.py, evidence.py, usage.py, export.py
│  │  ├─ services/study.py       # M10 복습 간격, 퀴즈, 준비도, 용어 재등장
│  │  ├─ services/explain.py     # M11
│  │  ├─ sync/clock.py           # 논리 시계
│  │  ├─ sync/service.py         # push 적용·충돌 규칙·pull
│  │  ├─ repo/base.py, sqlite_repo.py, supabase_repo.py
│  │  └─ routes/health.py, papers.py, analyze.py, terms.py, sync.py, study.py
│  ├─ eval/gold.jsonl, eval/run_eval.py
│  └─ tests/ (fixtures/, test_*.py, test_sync_scenarios.py)
│
├─ frontend/
│  ├─ package.json               # Node 26, @capacitor/* 9.2, @tauri-apps/* 2.x
│  ├─ vite.config.ts, tsconfig.json(paths만), components.json
│  ├─ capacitor.config.ts        # appId dev.hoverpaper.app, webDir dist
│  ├─ public/manifest.webmanifest, icons/
│  ├─ src/
│  │  ├─ main.tsx, index.css
│  │  ├─ lib/api.ts, highlight.ts, device.ts, platform.ts(tauri|capacitor|web 구분), utils.ts
│  │  ├─ sync/db.ts              # Dexie 테이블
│  │  ├─ sync/outbox.ts, sync/clock.ts, sync/engine.ts
│  │  ├─ pdf/PdfView.tsx         # pdf.js 렌더링 + 글자 층
│  │  ├─ pdf/InkLayer.tsx        # 펜 획 (perfect-freehand, 포인터 이벤트)
│  │  ├─ pdf/HighlightLayer.tsx  # 형광펜·용어 밑줄
│  │  ├─ pdf/coords.ts           # 화면 좌표 ↔ 페이지 비율 좌표 (테스트 대상)
│  │  ├─ components/ui/ (shadcn), PaperCard, AddPaperDialog, SectionView, TermPopover, ReaderToolbar, SyncBadge, Onboarding
│  │  ├─ pages/LibraryPage, ReaderPage, VocabPage, ReviewPage, QuizPage, ExplainPage, SettingsPage
│  │  └─ hooks/useTermStates.ts, useShortcuts.ts
│  ├─ tests/ (Vitest), e2e/ (Playwright)
│  ├─ src-tauri/                 # M8. tauri.conf.json, Cargo.toml
│  └─ android/                   # M9. npx cap add android 결과
```

일부러 뺀 것: Docker, 큐(pgmq), 폰 안 LLM, iOS 폴더, 데스크톱 앱에 백엔드 내장. 자리만 남기려고 빈 파일을 만들지 마. 마일스톤 표시(M12 등)가 있는 파일은 그 마일스톤에서 만들어.
