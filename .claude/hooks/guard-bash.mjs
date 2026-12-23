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
