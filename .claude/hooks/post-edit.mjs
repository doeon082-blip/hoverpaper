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
