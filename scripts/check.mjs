// 무엇: 백엔드·프론트의 테스트, 타입 검사, 린트를 한 번에 돌린다(npm run check).
// 왜: 마일스톤을 닫기 전에 같은 명령 하나로 확인하려고.
import { spawnSync } from 'node:child_process'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const STEPS = [
  ['backend', 'uv', ['run', 'pytest', '-q']],
  ['backend', 'uv', ['run', 'ruff', 'check', '.']],
  ['backend', 'uv', ['run', 'ruff', 'format', '--check', '.']],
  ['backend', 'uv', ['run', 'mypy', 'app']],
  ['frontend', 'npm', ['test', '--', '--run']],
  ['frontend', 'npx', ['tsc', '-b']],
  ['frontend', 'npx', ['oxlint']],
]

const failed = []
for (const [dir, cmd, args] of STEPS) {
  const label = `${dir}$ ${cmd} ${args.join(' ')}`
  console.log(`\n=== ${label}`)
  const result = spawnSync(cmd, args, { cwd: path.join(ROOT, dir), stdio: 'inherit', shell: process.platform === 'win32' })
  if (result.status !== 0) failed.push(label)
}
if (failed.length > 0) {
  console.error(`\n실패 ${failed.length}개:\n- ${failed.join('\n- ')}`)
  process.exit(1)
}
console.log('\n전부 통과')
