## CLAUDE.md와 설정 파일 전문

### CLAUDE.md (레포 루트에 그대로 저장)

```markdown
# HoverPaper 작업 규칙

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
```

### .claude/settings.json (네가 실행 전에 만듦)

```json
{
  "permissions": {
    "defaultMode": "acceptEdits",
    "allow": [
      "Bash(uv *)",
      "Bash(npm *)",
      "Bash(npx *)",
      "Bash(node *)",
      "Bash(cargo *)",
      "Bash(rustc --version)",
      "Bash(git init)",
      "Bash(git add *)",
      "Bash(git commit *)",
      "Bash(git status *)",
      "Bash(git diff *)",
      "Bash(git log *)",
      "Bash(pre-commit *)",
      "Bash(curl http://localhost:*)",
      "Bash(curl http://127.0.0.1:*)",
      "Bash(./gradlew *)",
      "Bash(bash scripts/smoke.sh)",
      "Bash(bash scripts/setup-mac.sh --dry-run)",
      "Bash(ollama list)"
    ],
    "deny": [
      "Read(./**/.env)",
      "Read(./**/.env.local)",
      "Edit(./**/.env)",
      "Edit(./**/.env.local)",
      "Read(~/.tauri/**)",
      "Bash(git push *)",
      "Bash(git remote *)",
      "Bash(rm -rf *)",
      "Bash(sudo *)",
      "Bash(brew install *)",
      "Bash(winget *)",
      "Bash(supabase *)",
      "Bash(vercel *)",
      "Bash(npm run tauri signer *)",
      "Bash(bash scripts/install-mac-service.sh)"
    ]
  },
  "hooks": {
    "PreToolUse": [
      {
        "matcher": "Bash",
        "hooks": [
          { "type": "command", "command": "node \"${CLAUDE_PROJECT_DIR}/.claude/hooks/guard-bash.mjs\"", "timeout": 5 }
        ]
      }
    ],
    "PostToolUse": [
      {
        "matcher": "Edit|Write",
        "hooks": [
          { "type": "command", "command": "node \"${CLAUDE_PROJECT_DIR}/.claude/hooks/post-edit.mjs\"", "timeout": 30 }
        ]
      }
    ]
  }
}
```

설치·서명 키·서비스 등록은 네 기기를 바꾸는 일이라 Claude Code가 못 하게 막아 뒀어. 그 대신 본문의 사람 확인 지점에서 네가 한 줄씩 실행해.

### 폴더별 CLAUDE.md

Claude Code는 시작할 때 루트 CLAUDE.md를 읽고, 하위 폴더의 CLAUDE.md는 그 폴더 파일을 읽거나 고칠 때 그때 불러와(공식 문서 “How CLAUDE.md files load”). 그래서 루트에는 공통 규칙·마일스톤·PROGRESS 규칙만 두고, 폴더별 스택·명령·금지사항은 아래 파일에 둔다. 두 곳이 다르면 그 폴더 안에서는 폴더 파일이 우선. 원본은 파일 묶음의 docs/folder-rules/ 아래에 있어. 처음부터 backend/ 같은 폴더에 넣어 두면 uv init, npm create vite, tauri init, cap add가 "빈 폴더가 아님"으로 멈출 수 있어서, Claude Code가 각 폴더 뼈대를 만든 직후 그 자리로 복사해(M0: backend·frontend, M8: src-tauri, M9: android).

`backend/CLAUDE.md`

```markdown
# backend 규칙
- Python 3.14, FastAPI, uv. 명령은 이 폴더에서: uv run pytest -q / uv run ruff check . / uv run mypy app
- 느린 테스트(Docling·MinerU)는 @pytest.mark.slow. 기본 실행에서 제외.
- 의존 방향: routes → services/sync → ingest/llm/repo. repo 함수 첫 인자는 user_id.
- 외부 호출(arXiv, Ollama, Gemini, Semantic Scholar)은 테스트에서 respx 목이나 fake provider.
- 마이그레이션을 바꾸면 sqlite·supabase 둘 다 + 컬럼 이름 일치 테스트.
- 금지: httpx 버전 고정, 사용자 URL 직접 요청, 토큰 원문 저장, print 디버깅(로깅 사용).
```

`frontend/CLAUDE.md`

```markdown
# frontend 규칙
- Node 26, Vite 8, React 19.3, TypeScript 7.1 strict, Tailwind 4, shadcn. 명령: npm test -- --run / npx tsc -b / npm run build / npx playwright test
- fetch는 src/lib/api.ts와 src/sync/engine.ts에서만. 플랫폼 분기는 src/lib/platform.ts에서만.
- 순수 함수(highlight.ts, pdf/coords.ts, sync/clock.ts)는 테스트를 먼저.
- 번들 기준: 첫 화면 gzip 120KB, 리더 200KB, PDF 보기 160KB. node scripts/check-bundle.mjs.
- 금지: tsconfig baseUrl, SPEC 목록 밖 shadcn 컴포넌트, 색만으로 구분하는 표시.
```

`frontend/src-tauri/CLAUDE.md` (데스크톱)

```markdown
# desktop(Tauri) 규칙
- Tauri 2.13. 명령: npm run tauri build (frontend 폴더에서). Rust가 없으면 빌드하지 말고 PROGRESS.md 사람 확인 대기에 적는다.
- fileAssociations에 pdf(role Viewer). 맥은 RunEvent::Opened, 윈도우는 실행 인자, 두 번째 실행은 single-instance로 넘김.
- 업데이트 서명 키는 환경 변수로만. 키 생성·읽기 금지.
- 윈도우 설치 파일은 만들지 않는다. scripts/build-windows.ps1만 작성.
```

`frontend/android/CLAUDE.md` (M9에서 `npx cap add android` 다음에 만듦)

```markdown
# android(Capacitor) 규칙
- Capacitor 9.2, minSdk 26, compileSdk 37. 명령: (frontend에서) npm run build && npx cap sync android, 이 폴더에서 ./gradlew assembleDebug
- 템플릿의 Gradle·Kotlin·JDK 버전을 바꾸지 않는다.
- AndroidManifest에 VIEW(application/pdf)·SEND 인텐트 필터. content:// 파일은 받자마자 앱 저장공간으로 복사.
- cleartext는 로컬 빌드 변형에만. 폰 모델 파일을 APK에 넣지 않는다.
```

### 반복 절차를 스킬로

프로젝트 스킬은 `.claude/skills/<이름>/SKILL.md`에 두고, 폴더 이름이 `/명령`이 돼. 예전 `.claude/commands/`는 스킬로 합쳐졌어(공식 문서). 자율 실행에서 Claude가 스스로 부르게 `disable-model-invocation`은 넣지 않아. M0에서 만들고, 루트 CLAUDE.md의 진행 방식에서 이 스킬들을 쓰라고 한 줄 더해.

`.claude/skills/resume/SKILL.md`

```markdown
---
name: resume
description: 작업을 시작하거나 끊긴 뒤 다시 시작할 때. PROGRESS.md를 읽고 다음 마일스톤을 이어서 진행한다.
---
1. PROGRESS.md를 읽는다. 없으면 틀을 만들고 M0부터.
2. git log --oneline -20으로 마지막 [M번호] 커밋을 확인하고 PROGRESS.md와 다르면 git 기록을 따른다.
3. git status가 깨끗하지 않으면 바뀐 파일이 어느 M 것인지 확인하고 그 M을 이어서 끝낸다.
4. SPEC.md 색인에서 다음 M의 행과 "매번" 행을 찾아 그 docs/spec/ 파일만 읽고 시작한다. SPEC 전체를 읽지 않는다. 순서: M0 → G1 → M1~M5 → G2 → M6~M16.
```

`.claude/skills/milestone-close/SKILL.md`

```markdown
---
name: milestone-close
description: 마일스톤 하나를 끝낼 때. 테스트, 린트, 타입 검사, 커밋, PROGRESS.md 갱신을 정해진 순서로 한다.
argument-hint: [M번호]
---
$ARGUMENTS 마일스톤을 닫는다.
1. docs/spec/27-milestones.md에서 이 M의 완료 기준 명령을 전부 실행한다.
2. npm run check (백엔드·프론트 테스트, tsc -b, ruff, mypy)를 실행한다.
3. 실패하면 고치고 1부터 다시. 이 M의 재시도 횟수를 PROGRESS.md에 올리고, 3번째 실패면 TODO에 원인·다음 할 일을 적고 멈춘다(다음 M으로).
4. 통과하면 git add -A && git commit (제목 끝에 [M번호]). --no-verify 금지.
5. PROGRESS.md에 끝난 M, 커밋 해시, 다음 할 일 한 줄을 적고 커밋에 포함한다.
```

`.claude/skills/gate/SKILL.md`

```markdown
---
name: gate
description: 실측 게이트 G1(실제 arXiv 논문으로 파서 고르기) 또는 G2(평가 세트로 LLM 고르기)를 실행할 때.
argument-hint: [g1|g2]
---
$ARGUMENTS 게이트를 실행한다. 기준·순서·기록 형식은 docs/spec/26-fixed-decisions.md를 따른다.
- g1: cd backend && uv run python -m bench.g1. arXiv는 3초에 1번. 결과는 bench/results/g1.json, 고른 파서를 config 기본값 PDF_PARSER에 저장.
- g2: cd backend && uv run python -m bench.g2. 설치된 Ollama 모델만(ollama list). 결과는 bench/results/g2.json, 고른 모델을 OLLAMA_MODEL 기본값에 저장.
- 게이트가 돌지 못하면(네트워크·모델 없음) SPEC의 1순위 기본값으로 두고 PROGRESS.md TODO에 적은 뒤 진행.
- 끝나면 milestone-close 스킬로 커밋(제목 끝 [G1] 또는 [G2]).
```

`.claude/skills/report/SKILL.md`

```markdown
---
name: report
description: M15와 M16이 끝났을 때 REPORT.md를 만들거나 갱신한다.
---
PROGRESS.md, bench/results/*.json, 테스트·커버리지 결과, docs/decisions.md를 읽고 docs/spec/27i-report.md 항목 순서대로 쓴다. 숫자는 실제로 돌린 것만, 안 돌린 건 "안 돌림". 마지막에 사람 확인 목록을 한 줄씩.
```

### 훅 (자동 검사)

위 settings.json의 `hooks`가 두 가지를 돌려. 스크립트는 윈도우에서도 돌게 Node로 썼고(jq 불필요) 전문은 아래에 있어. 파일 묶음에도 들어 있어서 M0 첫 수정부터 바로 돌아가. backend/·frontend/ 뼈대가 아직 없으면 검사 없이 통과해.

| 훅 | 언제 | 하는 일 | 결과 |
| --- | --- | --- | --- |
| `.claude/hooks/post-edit.mjs` | 파일을 고친 뒤(Edit·Write) | stdin JSON에서 `tool_input.file_path`를 읽어 backend의 .py면 `uv run ruff format`과 `uv run ruff check --fix` 그 파일만, frontend/src의 .ts·.tsx면 `frontend/node_modules/.bin/oxlint`로 그 파일만(오류만 막고 경고는 통과). 다른 파일은 바로 통과 | 남은 오류가 있으면 앞 20줄을 stderr로 내고 exit 2. PostToolUse에서 exit 2면 Claude가 그 내용을 보고 고침(공식 문서). 같은 파일이 연속 3번 실패하면 exit 0으로 바꾸고 `.claude/hooks/todo.log`에 남겨서 무한 반복을 막음 |
| `.claude/hooks/guard-bash.mjs` | Bash 명령 전 | `--no-verify`, `git push`, `.env`를 읽는 cat·head·less·grep, `curl ... \| sh`, `rm -rf`를 막음 | 막을 때 exit 2와 이유 한 줄. 입력을 못 읽으면 막음 |

- 타입 검사(tsc -b, mypy)와 테스트는 느려서 훅에 넣지 않고 milestone-close에서만.
- 권한 설정(deny)이 1차 차단이고, guard-bash는 명령을 다르게 써서 빠져나가는 것만 잡는 2차야. 같은 규칙을 두 곳에서 다르게 쓰지 않게, 훅은 위 목록만 막아.
- 훅 시간 제한: post-edit 30초, guard-bash 5초. 기본값은 600초라 꼭 적어야 해. 시간이 다 되면 결과는 버려지고 작업은 계속돼.
- M0 완료 기준에 추가: 샘플 stdin으로 두 훅을 돌리는 테스트(오류 있는 .py → exit 2, 깨끗한 파일 → exit 0, `git push` → exit 2, `.env` 읽기 → exit 2), 스킬 4개와 폴더별 CLAUDE.md 파일 존재 확인.

`.claude/hooks/post-edit.mjs`

```javascript
// post-edit.mjs: Claude Code가 파일을 고친 뒤(PostToolUse, Edit|Write) 그 파일 하나만 린트·포맷한다.
// 왜: 오류가 쌓이기 전에 바로 잡게 하려고. 느린 타입 검사·테스트는 /milestone-close에서만 돈다.
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync, appendFileSync } from "node:fs";
import path from "node:path";

// 무엇: 같은 파일이 연속으로 실패한 횟수를 기억하는 파일. 왜: 무한 수정 반복을 끊으려고.
const ROOT = process.env.CLAUDE_PROJECT_DIR || process.cwd();
const STATE = path.join(ROOT, ".claude", "hooks", ".state.json");
const TODO_LOG = path.join(ROOT, ".claude", "hooks", "todo.log");
const MAX_FAILS = 3;

/** stdin 전체를 문자열로 읽는다. 훅 입력은 JSON 한 덩어리로 들어온다. */
function readStdin() {
  try {
    return readFileSync(0, "utf8");
  } catch {
    return "";
  }
}

/** 명령 하나를 25초 제한으로 돌리고 종료 코드와 출력을 돌려준다. 훅 전체 제한(30초)보다 짧게. */
function run(cmd, args, cwd) {
  const r = spawnSync(cmd, args, { cwd, encoding: "utf8", timeout: 25_000 });
  return { code: r.status ?? 1, out: `${r.stdout ?? ""}${r.stderr ?? ""}` };
}

/** 실패 횟수 표를 읽는다. 파일이 없거나 깨졌으면 빈 표. */
function loadState() {
  try {
    return JSON.parse(readFileSync(STATE, "utf8"));
  } catch {
    return {};
  }
}

let filePath;
try {
  filePath = JSON.parse(readStdin())?.tool_input?.file_path;
} catch {
  process.exit(0); // 입력을 못 읽으면 검사하지 않고 통과. 이 훅은 막는 용도가 아니라서.
}
if (!filePath) process.exit(0);

const abs = path.resolve(ROOT, filePath);
const rel = path.relative(ROOT, abs).split(path.sep).join("/");
let result = null;

if (rel.startsWith("backend/") && rel.endsWith(".py") && existsSync(path.join(ROOT, "backend", "pyproject.toml"))) {
  // 백엔드 파이썬: 포맷 먼저, 그다음 고칠 수 있는 건 고치고 남은 오류만 보고.
  const cwd = path.join(ROOT, "backend");
  run("uv", ["run", "ruff", "format", abs], cwd);
  result = run("uv", ["run", "ruff", "check", "--fix", abs], cwd);
} else if (/^frontend\/src\/.*\.(ts|tsx)$/.test(rel) && existsSync(path.join(ROOT, "frontend", "node_modules", ".bin", "oxlint"))) {
  // 프론트 TS: Vite 템플릿의 oxlint로 그 파일만.
  result = run(path.join(ROOT, "frontend", "node_modules", ".bin", "oxlint"), [abs], path.join(ROOT, "frontend"));
} else {
  process.exit(0); // 대상이 아니거나 아직 M0 뼈대 전이면 통과.
}

const state = loadState();
if (result.code === 0) {
  delete state[rel];
  writeFileSync(STATE, JSON.stringify(state));
  process.exit(0);
}

state[rel] = (state[rel] ?? 0) + 1;
if (state[rel] >= MAX_FAILS) {
  // 같은 파일 3번 연속 실패: 더 붙잡지 않고 기록만 남긴다. /milestone-close에서 다시 걸린다.
  appendFileSync(TODO_LOG, `${new Date().toISOString()} ${rel}: lint ${MAX_FAILS}회 실패\n`);
  delete state[rel];
  writeFileSync(STATE, JSON.stringify(state));
  process.exit(0);
}
writeFileSync(STATE, JSON.stringify(state));
// exit 2 + stderr: PostToolUse에서는 이 내용이 Claude에게 전달돼 바로 고치게 된다.
process.stderr.write(`[post-edit] ${rel} 린트 오류 (${state[rel]}/${MAX_FAILS})\n`);
process.stderr.write(result.out.split("\n").slice(0, 20).join("\n") + "\n");
process.exit(2);
```

`.claude/hooks/guard-bash.mjs`

```javascript
// guard-bash.mjs: Bash 명령을 실행하기 전(PreToolUse) 위험한 명령 5종을 막는다.
// 왜: 권한 설정(deny)이 1차 차단이고, 이 훅은 명령을 다르게 써서 빠져나가는 경우만 잡는 2차 차단.
import { readFileSync } from "node:fs";

// 무엇: 막을 패턴과 이유. 왜: 목록을 짧게 고정해야 정상 명령을 잘못 막는 일이 적다.
const RULES = [
  [/--no-verify\b/, "pre-commit을 건너뛰는 --no-verify는 금지"],
  [/\bgit(\s+-\S+(\s+[^-\s]\S*)?)*\s+push\b/, "git push는 사람이 한다"],
  [/\b(cat|head|tail|less|more|grep|rg|sed|awk|bat|cp|source)\b[^|;&]*(^|[\s/'"=])\.env(\.local)?(?=$|[\s'";|&)])/, ".env는 읽거나 만들지 않는다(.env.example만)"],
  [/\b(curl|wget)\b[^;&]*\|\s*(sudo\s+)?(ba|z)?sh\b/, "내려받은 스크립트를 바로 실행하지 않는다"],
  [/\brm\s+(-\S*r\S*f|-\S*f\S*r)\S*\b/, "rm -rf는 금지"],
];

let command;
try {
  command = JSON.parse(readFileSync(0, "utf8"))?.tool_input?.command ?? "";
} catch {
  // 입력을 못 읽으면 판단할 수 없으니 막는다(공식 문서 예시와 같은 방식).
  process.stderr.write("[guard-bash] 훅 입력을 읽지 못해 막음\n");
  process.exit(2);
}

for (const [pattern, reason] of RULES) {
  if (pattern.test(command)) {
    // exit 2 + stderr: 명령이 막히고 이 이유가 Claude에게 전달된다.
    process.stderr.write(`[guard-bash] 막음: ${reason}\n`);
    process.exit(2);
  }
}
process.exit(0); // 결정하지 않음: 평소 권한 흐름대로.
```

`.gitignore`에 더할 줄: `.claude/hooks/.state.json`, `.claude/hooks/todo.log`, `.claude/settings.local.json`, `.env`, `.env.local`.

샌드박스에서 두 훅을 실제로 돌려 봤어(2026-12-23, Node 22, ruff 0.17.8, oxlint 1.98).

| 확인 | 결과 |
| --- | --- |
| guard-bash, 막아야 할 명령 | `git push`, `git -C x push`, `cd a && git push -u origin`, `--no-verify`, `cat .env`, `grep KEY backend/.env`, `cp .env.example .env`, `curl ... \| sh`, `rm -rf`, `rm -fr`, 깨진 입력 → 모두 exit 2 |
| guard-bash, 통과해야 할 명령 | `git status`, `git log`, `git --no-pager log`, `git commit -m 'feat: push 버튼'`, `cat .env.example`, `uv run pytest -q`, `npm run dev`, `rm -r dist` → 모두 exit 0. 처음엔 커밋 메시지 속 push를 막는 오탐이 있어서 패턴을 고침 |
| post-edit, 파이썬 | 깨끗한 파일 통과, 안 쓰는 import는 자동으로 지우고 통과, 정의 안 된 이름(F821)은 exit 2와 오류 내용, 같은 파일 3번째 실패는 통과 + todo.log 기록 |
| post-edit, TS | 깨끗한 파일 통과. oxlint 경고(debugger)는 막지 않음 |
| 속도 | guard-bash 38ms, post-edit .py 154ms, .ts 95ms |

- deny는 어떤 모드에서도 적용돼. 다만 Bash 패턴은 명령을 다르게 쓰면 빠져나갈 수 있어서 완전한 차단은 아니야. 진짜 방어는 "원격 저장소를 연결하지 않은 폴더에서 돌리기"와 "키는 .env에만".
- allow에 없는 명령은 매번 허락을 물어봐서 멈춘 것처럼 보일 수 있어. 중간에 한 번씩 화면을 확인해.
- `auto`나 `bypassPermissions` 모드는 프로젝트 설정에서 켤 수 없어.

### .pre-commit-config.yaml

```yaml
repos:
  - repo: https://github.com/gitleaks/gitleaks
    rev: v8.30.0            # pre-commit autoupdate가 고른 태그 (2026-12-23 샌드박스)
    hooks:
      - id: gitleaks-system # brew로 설치한 gitleaks를 씁. 없으면 "Executable gitleaks not found"로 실패
  - repo: https://github.com/astral-sh/ruff-pre-commit
    rev: v0.17.8
    hooks:
      - id: ruff-check
        args: [--fix]
        files: ^backend/
      - id: ruff-format
        files: ^backend/
```

프론트 포맷은 pre-commit에 넣지 않고 `npm run lint`로 CI에서만 확인해. Node 훅을 pre-commit이 따로 설치하면 느리고 깨지기 쉬워서.

### .github/workflows/ci.yml (개요)

- 트리거: push, pull\_request.
- job `secrets`: `actions/checkout@v7`(fetch-depth 0) → `gitleaks/gitleaks-action@v3`.
- job `backend`: checkout → `astral-sh/setup-uv@v10` → `uv sync --frozen` → `uv run ruff check .` → `uv run pytest -q`. working-directory backend.
- job `frontend`: checkout → `actions/setup-node@v7`(node-version 26, cache npm) → `npm ci` → `npx tsc -b` → `npm test -- --run` → `npm run build`.
- docling은 torch를 끌고 와서 무거워. `pyproject.toml`에서 `pdf` 선택 의존성 그룹으로 빼고, CI는 그 그룹 없이 돌려. Docling이 없으면 pdf.py는 pypdfium2 폴백을 쓰니까 테스트는 그대로 통과해야 함.
- 위 메이저 버전은 2026-12-23에 각 저장소의 최신 태그를 조회해서 골랐어. 메이저가 올라간 만큼 입력 이름이 바뀌었을 수 있으니, CI가 입력 이름 오류로 실패하면 해당 액션 README대로 고쳐. gitleaks-action은 개인 계정 저장소면 라이선스 키 없이 쓸 수 있다고 알려져 있지만 v3에서도 그런지는 못 봤어.

### Claude Code 시작 프롬프트 (한 줄)

```
CLAUDE.md와 PROGRESS.md(있으면)를 전부 읽고, SPEC.md는 색인만 읽어. 색인에서 지금 할 마일스톤 행과 "매번" 행의 docs/spec/ 파일만 읽고 진행해. PROGRESS.md가 없으면 M0부터 M16까지 순서대로 끝까지 가. 질문하지 말고, 막히면 규칙대로 TODO나 사람 확인 대기로 남기고 넘어가. 마일스톤마다 /milestone-close로 테스트·커밋·PROGRESS.md 갱신을 하고, 끝나면 /report로 REPORT.md를 완성해.
```

멈춘 뒤 다시 시작할 때도 이 프롬프트를 그대로 다시 넣으면 돼.
