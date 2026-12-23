// 무엇: 백엔드(8000)와 화면 개발 서버(5173)를 함께 띄운다(npm run dev).
// 왜: 터미널 두 개를 열지 않고, Ctrl+C 한 번에 둘 다 끝내려고.
import { spawn } from 'node:child_process'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const OLLAMA_URL = process.env.OLLAMA_BASE_URL ?? 'http://localhost:11434'

try {
  await fetch(`${OLLAMA_URL}/api/tags`, { signal: AbortSignal.timeout(2000) })
} catch {
  console.warn(`[dev] Ollama가 꺼져 있어요(${OLLAMA_URL}). 분석 버튼은 "Ollama를 켜 주세요"를 보여 줘요.`)
}

const shell = process.platform === 'win32'
const children = [
  spawn('uv', ['run', 'uvicorn', 'app.main:app', '--reload', '--port', '8000'], { cwd: path.join(ROOT, 'backend'), stdio: 'inherit', shell }),
  spawn('npm', ['run', 'dev'], { cwd: path.join(ROOT, 'frontend'), stdio: 'inherit', shell }),
]

let stopping = false
function stop(code = 0) {
  if (stopping) return
  stopping = true
  for (const child of children) child.kill('SIGTERM')
  process.exitCode = code
}
process.on('SIGINT', () => stop(0))
process.on('SIGTERM', () => stop(0))
for (const child of children) child.on('exit', (code) => stop(code ?? 0))
