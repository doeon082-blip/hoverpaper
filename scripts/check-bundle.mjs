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
  const key = Object.keys(manifest).find((k) => k.endsWith(suffix))
  if (!key) throw new Error(`manifest에 ${suffix}가 없어요`)
  return key
}

const kilobytes = (keys) =>
  [...keys].reduce((sum, k) => sum + gzipSync(readFileSync(join(dist, manifest[k].file))).length, 0) /
  1024

const entry = Object.keys(manifest).find((k) => manifest[k].isEntry)
const first = closure(entry)
const reader = closure(find('pages/ReaderPage.tsx'), new Set(first))
// PDF 보기는 리더에서 '원본 PDF'를 눌렀을 때 더 받는 양(pdf.js 워커는 따로 도는 파일이라 제외).
const pdf = [...closure(find('pdf/PdfView.tsx'))].filter((k) => !reader.has(k))

const rows = [
  ['첫 화면', kilobytes(first), 120],
  ['리더', kilobytes(reader), 200],
  ['PDF 보기(추가분)', kilobytes(pdf), 160],
]
let failed = false
for (const [name, size, limit] of rows) {
  const ok = size <= limit
  failed ||= !ok
  console.log(`${ok ? 'OK  ' : 'OVER'} ${name}: ${size.toFixed(1)}KB / ${limit}KB`)
}
process.exit(failed ? 1 : 0)
