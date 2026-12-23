// 무엇: 실행에 필요한 것들을 한 번에 점검하고, 빠진 것은 칠 명령을 한 줄씩 알려 준다(npm run doctor).
// 왜: "왜 안 켜지지?"를 스스로 풀 수 있게. 아무것도 설치하거나 바꾸지 않는다.
import { spawnSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import net from 'node:net'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const MODEL = process.env.OLLAMA_MODEL ?? 'gemma4:26b'
const RED = '\x1b[31m'
const GREEN = '\x1b[32m'
const GRAY = '\x1b[90m'
const RESET = '\x1b[0m'
let problems = 0

function ok(message) {
  console.log(`${GREEN}통과${RESET} ${message}`)
}
function fail(message, fix) {
  problems += 1
  console.log(`${RED}필요${RESET} ${message}\n     이 명령을 치세요: ${fix}`)
}
function optional(message, fix) {
  console.log(`${GRAY}선택 ${message}${fix ? ` → ${fix}` : ''}${RESET}`)
}
function output(cmd, args) {
  const result = spawnSync(cmd, args, { encoding: 'utf8', timeout: 15_000 })
  return result.status === 0 ? `${result.stdout}${result.stderr}`.trim() : null
}
function portFree(port) {
  return new Promise((resolve) => {
    const server = net.createServer()
    server.once('error', () => resolve(false))
    server.listen(port, '127.0.0.1', () => server.close(() => resolve(true)))
  })
}

if (process.version.startsWith('v26')) ok(`Node ${process.version}`)
else fail(`Node 26이 아니에요(${process.version})`, 'brew install node@26')

if (output('uv', ['--version'])) {
  ok(output('uv', ['--version']))
  if (output('uv', ['python', 'find', '3.14'])) ok('Python 3.14')
  else fail('Python 3.14가 없어요', 'uv python install 3.14')
} else {
  fail('uv가 없어요', 'brew install uv')
}

if (process.platform === 'darwin') {
  const major = Number((output('sw_vers', ['-productVersion']) ?? '0').split('.')[0])
  if (major >= 14) ok(`macOS ${major}`)
  else optional(`macOS ${major}: MinerU는 14 이상 필요(Docling으로 대신)`)
}

if (output('gitleaks', ['version'])) ok('gitleaks')
else optional('gitleaks 없음(커밋 전 키 검사)', 'brew install gitleaks')
if (output('cargo', ['--version'])) ok('Rust (데스크톱 앱)')
else optional('Rust 없음: 데스크톱 앱을 빌드할 때만', 'brew install rustup && rustup-init')
if (output('java', ['-version'])) ok('JDK (안드로이드 앱)')
else optional('JDK 없음: 안드로이드 빌드 때만(Android Studio 내장 JDK 권장)')
const sdk = process.env.ANDROID_HOME ?? path.join(os.homedir(), 'Library', 'Android', 'sdk')
if (existsSync(sdk)) ok('Android SDK')
else optional('Android SDK 없음: 안드로이드 빌드 때만', 'https://developer.android.com/studio')

try {
  const base = process.env.OLLAMA_BASE_URL ?? 'http://localhost:11434'
  const response = await fetch(`${base}/api/tags`, { signal: AbortSignal.timeout(3000) })
  const names = (await response.json()).models.map((m) => m.name)
  ok('Ollama 실행 중')
  if (names.includes(MODEL)) ok(`모델 ${MODEL}`)
  else fail(`모델 ${MODEL}이 없어요(설치됨: ${names.join(', ') || '없음'})`, `ollama pull ${MODEL}  (또는 backend/.env의 OLLAMA_MODEL 바꾸기)`)
} catch {
  fail('Ollama가 꺼져 있어요', 'ollama serve  (또는 Ollama 앱 열기)')
}

const envPath = path.join(ROOT, 'backend', '.env')
if (existsSync(envPath)) {
  // 값은 읽어 보여 주지 않는다. 어떤 이름이 채워져 있는지만 확인.
  const filled = new Set(
    readFileSync(envPath, 'utf8')
      .split('\n')
      .filter((line) => /^[A-Z0-9_]+=\s*\S/.test(line))
      .map((line) => line.split('=')[0]),
  )
  ok(`backend/.env (채운 항목 ${filled.size}개)`)
  if (!filled.has('GEMINI_API_KEY')) optional('GEMINI_API_KEY 비어 있음(클라우드 비교 때만)')
} else {
  optional('backend/.env 없음: 로컬 모드 기본값으로 동작', 'cp backend/.env.example backend/.env')
}

for (const port of [8000, 5173]) {
  if (await portFree(port)) ok(`포트 ${port} 비어 있음`)
  else optional(`포트 ${port} 사용 중: 이미 켜 둔 서버가 있는지 확인`)
}

console.log(problems === 0 ? '\n필수 항목은 모두 준비됐어요.' : `\n필수 항목 ${problems}개를 먼저 해결하세요.`)
process.exitCode = problems === 0 ? 0 : 1
