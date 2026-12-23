import { describe, expect, it } from 'vitest'

import { readDocument, unzip, xmlText } from '@/lib/documents'

const deflate = async (data: Uint8Array<ArrayBuffer>) =>
  new Uint8Array(
    await new Response(new Response(data).body!.pipeThrough(new CompressionStream('deflate-raw'))).arrayBuffer(),
  )

/** 시험용 zip(압축 방식 8, CRC는 읽지 않으므로 0). */
async function zip(files: [string, Uint8Array<ArrayBuffer>][]): Promise<Uint8Array<ArrayBuffer>> {
  const parts: Uint8Array<ArrayBuffer>[] = []
  const central: Uint8Array<ArrayBuffer>[] = []
  let offset = 0
  const header = (size: number) => ({ bytes: new Uint8Array(size), view: null as unknown as DataView })
  for (const [name, content] of files) {
    const label = new TextEncoder().encode(name)
    const body = await deflate(content)
    const local = header(30 + label.length)
    local.view = new DataView(local.bytes.buffer)
    local.view.setUint32(0, 0x04034b50, true)
    local.view.setUint16(8, 8, true)
    local.view.setUint32(18, body.length, true)
    local.view.setUint16(26, label.length, true)
    local.bytes.set(label, 30)
    const entry = header(46 + label.length)
    entry.view = new DataView(entry.bytes.buffer)
    entry.view.setUint32(0, 0x02014b50, true)
    entry.view.setUint16(10, 8, true)
    entry.view.setUint32(20, body.length, true)
    entry.view.setUint16(28, label.length, true)
    entry.view.setUint32(42, offset, true)
    entry.bytes.set(label, 46)
    central.push(entry.bytes)
    parts.push(local.bytes, body)
    offset += local.bytes.length + body.length
  }
  const end = new Uint8Array(22)
  const view = new DataView(end.buffer)
  view.setUint32(0, 0x06054b50, true)
  view.setUint16(10, files.length, true)
  view.setUint32(16, offset, true)
  const all = [...parts, ...central, end]
  const out = new Uint8Array(all.reduce((size, part) => size + part.length, 0))
  all.reduce((at, part) => (out.set(part, at), at + part.length), 0)
  return out
}

const text = (value: string) => new TextEncoder().encode(value)

describe('서류에서 글 꺼내기', () => {
  it('한글(hwpx) 글 태그 안의 탭·줄바꿈 때문에 글이 빠지지 않는다', () => {
    const xml =
      '<hp:p id="1"><hp:run><hp:t>이름<hp:tab width="4000"/>홍길동<hp:lineBreak/>2027년<hp:fwSpace/>1학기</hp:t></hp:run></hp:p>'
    expect(xmlText(xml)).toBe('이름 홍길동\n2027년 1학기')
  })

  it('워드의 줄바꿈은 살리고, 탭 위치 설정은 글이 아니다', () => {
    const xml =
      '<w:p><w:pPr><w:tabs><w:tab w:val="left" w:pos="100"/></w:tabs></w:pPr><w:r><w:t>첫 줄</w:t><w:br/>' +
      '<w:t xml:space="preserve">둘째 &amp; 줄</w:t><w:tab/><w:t>끝</w:t></w:r></w:p>'
    expect(xmlText(xml)).toBe('첫 줄\n둘째 & 줄 끝')
  })

  it('표 안의 문단은 앞 문단과 붙지 않는다', () => {
    const xml =
      '<hp:p><hp:run><hp:t>제목</hp:t><hp:tbl><hp:tc><hp:subList><hp:p paraPrIDRef="0"><hp:run><hp:t>셀</hp:t>' +
      '</hp:run></hp:p></hp:subList></hp:tc></hp:tbl></hp:run></hp:p>'
    expect(xmlText(xml)).toBe('제목\n셀')
  })

  it('윈도우 메모장의 유니코드(UTF-16) 글도 읽는다', async () => {
    const bytes = [0xff, 0xfe, ...[...'장학금 안내'].flatMap((c) => [c.charCodeAt(0) & 0xff, c.charCodeAt(0) >> 8])]
    const file = { name: 'a.txt', size: bytes.length, arrayBuffer: async () => new Uint8Array(bytes).buffer }
    expect(await readDocument(file as File)).toBe('장학금 안내')
  })

  it('섹션은 번호 순서대로, 다 합쳐 너무 커지면 멈춘다', async () => {
    const ordered = await zip([
      ['Contents/section10.xml', text('열')],
      ['Contents/section2.xml', text('둘')],
    ])
    expect(await unzip(ordered, /section/)).toEqual(['둘', '열'])
    const big = new Uint8Array(8 * 1024 * 1024)
    const bomb = await zip([0, 1, 2].map((n) => [`Contents/section${n}.xml`, big]))
    await expect(unzip(bomb, /section/)).rejects.toThrow('너무 큰')
  })
})
