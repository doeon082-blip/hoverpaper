// 번들 크기 검사(gzip). 첫 화면 / 리더 / PDF 보기 기준은 docs/spec/07-ux-checklist.md.
// 사용: (frontend에서) npm run build && node ../scripts/check-bundle.mjs
import { existsSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { gzipSync } from 'node:zlib'

const dist = join(dirname(fileURLToPath(import.meta.url)), '..', 'frontend', 'dist')
const manifestPath = join(dist, '.vite', 'manifest.json')
if (!existsSync(manifestPath)) {
  console.error('dist가 없어요. frontend에서 npm run build를 먼저 실행해 주세요.')
  process.exit(1)
}
const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))

/** 그 조각과, 함께 내려받는(정적 import) 조각들. */
function closure(key, seen = new Set()) {
  if (seen.has(key)) return seen
  seen.add(key)
  for (const next of manifest[key].imports ?? []) closure(next, seen)
  return seen
}

function find(suffix) {
  // 여러 곳에서 함께 쓰는 조각은 경로 대신 이름만 남는다.
  const name = suffix.split('/').pop().replace(/\.[a-z]+$/, '')
  const key =
    Object.keys(manifest).find((k) => k.endsWith(suffix)) ??
    Object.keys(manifest).find((k) => k.startsWith('_') && manifest[k].name === name)
  if (!key) throw new Error(`manifest에 ${suffix}가 없어요`)
  return key
}

/** 여러 화면이 함께 쓰는 라이브러리 조각은 이름이 바뀔 수 있어 안의 글자로 찾는다. */
function findByContent(marker) {
  const key = Object.keys(manifest).find(
    (k) => manifest[k].file.endsWith('.js') && readFileSync(join(dist, manifest[k].file), 'utf8').includes(marker),
  )
  if (!key) throw new Error(`${marker}가 든 조각이 없어요`)
  return key
}

const kilobytes = (keys) =>
  [...keys].reduce((sum, k) => sum + gzipSync(readFileSync(join(dist, manifest[k].file))).length, 0) /
  1024

const entry = Object.keys(manifest).find((k) => manifest[k].isEntry)
// 화면마다 '새로 받는 JS'를 잰다(명세 15-measurements와 같은 방식).
const first = closure(entry)
const without = (keys, ...loaded) => [...keys].filter((k) => !loaded.some((set) => set.has(k)))
// 첫 화면을 그린 뒤에 뒤에서 받는 것: 동기화(Dexie)와 알림.
const background = new Set(
  without(new Set([...closure(find('sync/engine.ts')), ...closure(findByContent('data-sonner-toaster'))]), first),
)
// 리더에는 수식(KaTeX)도 넣어서 잰다.
const reader = new Set(
  without(
    new Set([...closure(find('pages/ReaderPage.tsx')), ...closure(find('lib/reader/math.ts'))]),
    first,
    background,
  ),
)
const pdf = without(closure(find('pdf/PdfView.tsx')), first, background, reader)

const rows = [
  ['첫 화면', kilobytes(first), 120],
  ['리더', kilobytes(reader), 200],
  // pdf.js 워커는 따로 도는 파일이라 제외.
  ['PDF 보기', kilobytes(pdf), 160],
]
console.log(`     (뒤에서 받는 동기화·알림: ${kilobytes(background).toFixed(1)}KB)`)
let failed = false
for (const [name, size, limit] of rows) {
  const ok = size <= limit
  failed ||= !ok
  console.log(`${ok ? 'OK  ' : 'OVER'} ${name}: ${size.toFixed(1)}KB / ${limit}KB`)
}
process.exit(failed ? 1 : 0)
