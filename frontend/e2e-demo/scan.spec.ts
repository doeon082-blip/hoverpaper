import { expect, test } from '@playwright/test'
import { deflateRawSync } from 'node:zlib'

const URL = 'http://127.0.0.1:4913/#/scan'

/** 파일 하나가 든 zip(워드 문서 흉내). CRC는 읽지 않으므로 0. */
function zip(name: string, body: string): Buffer {
  const data = deflateRawSync(Buffer.from(body))
  const nameBytes = Buffer.from(name)
  const local = Buffer.alloc(30)
  local.writeUInt32LE(0x04034b50, 0)
  local.writeUInt16LE(8, 8)
  local.writeUInt32LE(data.length, 18)
  local.writeUInt16LE(nameBytes.length, 26)
  const central = Buffer.alloc(46)
  central.writeUInt32LE(0x02014b50, 0)
  central.writeUInt16LE(8, 10)
  central.writeUInt32LE(data.length, 20)
  central.writeUInt16LE(nameBytes.length, 28)
  const end = Buffer.alloc(22)
  end.writeUInt32LE(0x06054b50, 0)
  end.writeUInt16LE(1, 10)
  end.writeUInt32LE(30 + nameBytes.length + data.length, 16)
  return Buffer.concat([local, nameBytes, data, central, nameBytes, end])
}

test('서류 훑기: 예시, 워드 파일, PDF, 논문 전체', async ({ page }) => {
  const problems: string[] = []
  page.on('pageerror', (error) => problems.push(error.message))
  await page.goto(URL)
  await page.getByRole('button', { name: '예시로 해 보기' }).click()
  const money = page.getByRole('region', { name: '날짜와 금액' })
  await expect(money).toContainText('2027년 2월 26일')
  await expect(money).toContainText('1,500,000원')
  await expect(page.getByRole('region', { name: '해야 할 일이 보이는 문장' })).toContainText('제출해야')

  const xml = '<w:document><w:p><w:r><w:t>등록금 500,000원을 4월 1일까지 납부해야 합니다.</w:t></w:r></w:p></w:document>'
  const file = page.getByLabel('파일 열기', { exact: false })
  await file.setInputFiles({ name: 'a.docx', mimeType: 'application/zip', buffer: zip('word/document.xml', xml) })
  await expect(money).toContainText('500,000원')

  await file.setInputFiles('src/lib/demo/sample.pdf')
  await expect(page.getByText('sample.pdf · 약', { exact: false })).toBeVisible()
  await expect(page.getByRole('region', { name: '자주 나오는 말' })).toBeVisible()

  await page.goto('http://127.0.0.1:4913/#/papers/13ccc753-d610-4073-8edf-e0248634d4cc')
  await page.getByRole('link', { name: '전체 훑기' }).click()
  await expect(page.getByText('How Spaced Review Helps Memory (sample text) · 약', { exact: false })).toBeVisible()
  expect(problems).toEqual([])
})

const BAD: [string, Buffer, string][] = [
  ['빈.txt', Buffer.alloc(0), '빈 파일'],
  ['a.pdf', Buffer.from('%PDF-1.7\nbroken'), 'PDF를 읽지 못했어요'],
  ['a.docx', Buffer.from('PK\x03\x04junk'), '깨졌거나'],
  ['a.zip', zip('other.txt', 'x'), 'docx)와 한글(hwpx) 문서만'],
  ['a.hwp', Buffer.from('HWP Document File'), '옛 형식'],
  ['a.exe', Buffer.from([77, 90, 0, 0, 1, 2]), '글 파일이 아니에요'],
  ['space.txt', Buffer.from('   \n\n  '), '글자를 찾지 못했어요'],
]

test('서류 훑기: 이상한 파일에는 멈추지 않고 이유를 말한다', async ({ page }) => {
  const problems: string[] = []
  page.on('pageerror', (error) => problems.push(error.message))
  await page.goto(URL)
  const file = page.getByLabel('파일 열기', { exact: false })
  for (const [name, buffer, message] of BAD) {
    await file.setInputFiles({ name, mimeType: 'application/octet-stream', buffer })
    await expect(page.getByRole('status').filter({ hasText: message })).toBeVisible()
  }
  const box = page.getByRole('textbox', { name: '훑어볼 글' })
  await box.fill('<script>alert(1)</script> <img src=x onerror=alert(1)> 를 제출해야 합니다.')
  await page.getByRole('button', { name: '훑어보기' }).click()
  await expect(page.getByRole('region', { name: '해야 할 일이 보이는 문장' })).toContainText('<script>')
  await box.fill('😀'.repeat(5000))
  await page.getByRole('button', { name: '훑어보기' }).click()
  await expect(page.getByText('읽을 글이 없어요.')).toBeVisible()
  expect(problems).toEqual([])
})

test('번역: 브라우저 번역기가 있으면 그것으로, 없으면 이유를 말한다', async ({ page }) => {
  await page.addInitScript(() => {
    const fake = { availability: async () => 'available', create: async () => ({ translate: async (t: string) => `옮김:${t}` }) }
    Object.defineProperty(window, 'Translator', { value: location.hash.includes('none') ? undefined : fake })
  })
  await page.goto('http://127.0.0.1:4913/#/papers/13ccc753-d610-4073-8edf-e0248634d4cc')
  await page.getByRole('button', { name: '한국어로 번역' }).click()
  await expect(page.getByText('옮김:We explain why', { exact: false })).toBeVisible()
  await page.goto('http://127.0.0.1:4913/?x=1#/papers/13ccc753-d610-4073-8edf-e0248634d4cc?none')
  await page.getByRole('button', { name: '한국어로 번역' }).click()
  await expect(page.getByRole('status').filter({ hasText: '번역기가 없어요' })).toBeVisible()
})

test('어두운 테마에서 인쇄해도 흰 종이에 검은 글씨, 그 PDF의 한글도 다시 읽힌다', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' })
  await page.goto(URL)
  await page.getByRole('button', { name: '예시로 해 보기' }).click()
  const todo = page.getByRole('region', { name: '해야 할 일이 보이는 문장' })
  await expect(todo).toBeVisible()
  await page.emulateMedia({ media: 'print', colorScheme: 'dark' })
  await expect(todo).toHaveCSS('background-color', 'rgb(255, 255, 255)')
  await expect(page.getByRole('button', { name: '영어로 번역' })).toBeHidden()
  const pdf = await page.pdf({ format: 'A4' })
  await page.emulateMedia({ media: 'screen' })
  await page.getByLabel('파일 열기', { exact: false }).setInputFiles({ name: '한글.pdf', mimeType: 'application/pdf', buffer: pdf })
  await expect(page.getByText('한글.pdf · 약', { exact: false })).toBeVisible()
  await expect(page.getByRole('textbox', { name: '훑어볼 글' })).toHaveValue(/장학금 신청 서류는 2027년 2월 26일까지 학과 사무실에 제출해야 합니다/)
})
