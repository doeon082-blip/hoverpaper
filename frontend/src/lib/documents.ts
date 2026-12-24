/** 서류 파일에서 글만 꺼낸다(PDF, 워드 docx, 한글 hwpx, 텍스트). 전부 브라우저 안에서 한다. */

import { pdfAssets } from '@/lib/pdfAssets'

export const MAX_FILE_BYTES = 30 * 1024 * 1024
const MAX_UNZIPPED = 20 * 1024 * 1024
const MAX_PAGES = 300

/** 사용자에게 그대로 보여 줄 수 있는 말을 담은 오류. */
export class DocumentError extends Error {}

/** 압축을 풀면서 크기를 센다(작은 파일이 거대하게 풀리는 것을 막는다). */
async function inflate(data: Uint8Array<ArrayBuffer>): Promise<Uint8Array> {
  // Blob.stream()보다 널리 되는 방법(시험 환경 포함).
  const stream = new Response(data).body!.pipeThrough(new DecompressionStream('deflate-raw'))
  const reader = stream.getReader()
  const parts: Uint8Array[] = []
  let size = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    size += value.length
    if (size > MAX_UNZIPPED) {
      await reader.cancel()
      throw new DocumentError('압축을 풀면 너무 큰 파일이에요.')
    }
    parts.push(value)
  }
  const out = new Uint8Array(size)
  let at = 0
  for (const part of parts) {
    out.set(part, at)
    at += part.length
  }
  return out
}

/** zip 안에서 이름이 맞는 파일들을 이름 순서로 꺼낸다. 풀린 크기는 모두 합쳐 센다. */
export async function unzip(data: Uint8Array<ArrayBuffer>, wanted: RegExp): Promise<string[]> {
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength)
  let end = data.length - 22
  while (end >= 0 && view.getUint32(end, true) !== 0x06054b50) end -= 1
  if (end < 0) throw new DocumentError('파일이 깨졌거나 지원하지 않는 형식이에요.')
  const count = view.getUint16(end + 10, true)
  let at = view.getUint32(end + 16, true)
  const found: [string, string][] = []
  let total = 0
  for (let i = 0; i < count; i += 1) {
    if (view.getUint32(at, true) !== 0x02014b50) break
    const method = view.getUint16(at + 10, true)
    const size = view.getUint32(at + 20, true)
    const nameLength = view.getUint16(at + 28, true)
    const local = view.getUint32(at + 42, true)
    const name = new TextDecoder().decode(data.subarray(at + 46, at + 46 + nameLength))
    at += 46 + nameLength + view.getUint16(at + 30, true) + view.getUint16(at + 32, true)
    if (!wanted.test(name)) continue
    const start = local + 30 + view.getUint16(local + 26, true) + view.getUint16(local + 28, true)
    const body = data.slice(start, start + size)
    if (method !== 0 && method !== 8) throw new DocumentError('지원하지 않는 압축 방식이에요.')
    const bytes = method === 8 ? await inflate(body) : body
    total += bytes.length
    if (total > MAX_UNZIPPED) throw new DocumentError('압축을 풀면 너무 큰 파일이에요.')
    found.push([name, new TextDecoder().decode(bytes)])
  }
  return found.sort((a, b) => a[0].localeCompare(b[0], undefined, { numeric: true })).map((f) => f[1])
}

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" }

// 글 조각(w:t, hp:t), 탭, 줄바꿈. 워드의 <w:tab w:val=.../>은 탭 위치 설정이라 빼고 빈 것만.
const PIECE = /<(w:t|hp:t)(?:\s[^>]*)?(?<!\/)>([\s\S]*?)<\/\1>|<w:tab\s*\/>|<hp:tab\b[^>]*\/>|<w:br\b[^>]*\/>|<hp:lineBreak\b[^>]*\/>/g

/** 한글(hwpx)은 글 태그 안에 탭·줄바꿈·빈칸 태그가 섞여 있다. */
const inner = (value: string) =>
  value
    .replace(/<hp:lineBreak\b[^>]*>/g, '\n')
    .replace(/<hp:(?:tab|fwSpace|nbSpace)\b[^>]*>/g, ' ')
    .replace(/<[^>]*>/g, '')

/** 워드·한글 문서의 XML에서 문단마다 한 줄씩. */
export function xmlText(xml: string): string {
  return xml
    .split(/<\/?(?:w|hp):p(?=[\s>])[^>]*>/)
    .map((paragraph) =>
      [...paragraph.matchAll(PIECE)]
        .map((m) => {
          if (m[2] !== undefined) return inner(m[2])
          return /^<(?:w:br|hp:lineBreak)/.test(m[0]) ? '\n' : ' '
        })
        .join('')
        .replace(/&(#x?[0-9a-fA-F]+|[a-z]+);/g, (whole, code: string) => {
          if (code[0] !== '#') return ENTITIES[code] ?? whole
          const n = code[1] === 'x' ? Number.parseInt(code.slice(2), 16) : Number(code.slice(1))
          return n >= 0 && n <= 0x10ffff ? String.fromCodePoint(n) : whole
        }),
    )
    .filter((line) => line.trim())
    .join('\n')
}

async function pdfText(data: Uint8Array): Promise<string> {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs') // PdfView와 같은 이유로 호환 빌드
  const worker = (await import('pdfjs-dist/legacy/build/pdf.worker.min.mjs?url')).default
  pdfjs.GlobalWorkerOptions.workerSrc = worker
  const task = pdfjs.getDocument({ data, ...pdfAssets() })
  try {
    const pdf = await task.promise
    const pages: string[] = []
    for (let n = 1; n <= Math.min(pdf.numPages, MAX_PAGES); n += 1) {
      const content = await (await pdf.getPage(n)).getTextContent()
      pages.push(
        content.items.map((i) => ('str' in i ? i.str + (i.hasEOL ? '\n' : '') : '')).join(''),
      )
    }
    return pages.join('\n')
  } catch (error) {
    if ((error as Error).name === 'PasswordException') {
      throw new DocumentError('암호가 걸린 PDF예요. 암호를 푼 파일을 올려 주세요.')
    }
    throw new DocumentError('PDF를 읽지 못했어요. 파일이 깨졌을 수 있어요.')
  } finally {
    void task.destroy()
  }
}

/** UTF-8이 아니면 옛 윈도우 한글(EUC-KR)로 읽는다. BOM이 있으면 UTF-16(메모장의 '유니코드'). */
function plainText(data: Uint8Array): string {
  if (data[0] === 0xff && data[1] === 0xfe) return new TextDecoder('utf-16le').decode(data)
  if (data[0] === 0xfe && data[1] === 0xff) return new TextDecoder('utf-16be').decode(data)
  if (data.subarray(0, 4000).includes(0)) {
    throw new DocumentError('글 파일이 아니에요. PDF, docx, hwpx, txt를 올려 주세요.')
  }
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(data)
  } catch {
    return new TextDecoder('euc-kr').decode(data)
  }
}

export async function readDocument(file: File): Promise<string> {
  if (file.size === 0) throw new DocumentError('빈 파일이에요.')
  if (file.size > MAX_FILE_BYTES) throw new DocumentError('파일은 30MB까지 읽을 수 있어요.')
  const data = new Uint8Array(await file.arrayBuffer())
  const head = String.fromCharCode(...data.subarray(0, 8))
  const name = file.name.toLowerCase()
  let text: string
  if (head.startsWith('%PDF-')) {
    text = await pdfText(data)
  } else if (head.startsWith('PK')) {
    const parts = await unzip(data, /^(word\/document\.xml|Contents\/section\d+\.xml)$/)
    if (parts.length === 0) {
      throw new DocumentError('워드(docx)와 한글(hwpx) 문서만 읽을 수 있어요.')
    }
    text = parts.map(xmlText).join('\n')
  } else if (name.endsWith('.hwp') || head.startsWith('\xd0\xcf\x11\xe0')) {
    throw new DocumentError('옛 형식(hwp, doc)은 못 읽어요. PDF나 hwpx, docx로 저장해 주세요.')
  } else {
    text = plainText(data)
  }
  if (!text.trim()) {
    throw new DocumentError('글자를 찾지 못했어요. 사진처럼 찍힌 문서는 설치판에서 올려 주세요.')
  }
  return text.normalize('NFC')
}
