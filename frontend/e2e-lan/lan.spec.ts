import { expect, test } from '@playwright/test'

import { pdf } from '../e2e/helpers'
import { isPlainRemote } from '../src/lib/network'

const LOCAL = `http://127.0.0.1:${process.env.E2E_LAN_PORT}`

test('맥 IP로 접속: 연결 전에는 막히고, 6자리 코드로 연결하면 읽고 분석한다', async ({
  page,
  request,
}) => {
  // 맥 앞에서: 다른 기기 연결을 켜고 코드를 만든다.
  await request.put(`${LOCAL}/remote-access`, { data: { enabled: true } })
  // 서버가 듣는 주소를 바꾸려고 다시 시작하는 동안 기다린다.
  await new Promise((done) => setTimeout(done, 1500))
  await expect.poll(() => request.get(`${LOCAL}/health`).then((r) => r.ok(), () => false)).toBe(true)
  const made = await request.post(`${LOCAL}/devices/pairing-code`)
  const { code, urls } = (await made.json()) as { code: string; urls: string[] }
  test.skip(urls.length === 0, '사설망 주소가 없는 컴퓨터')
  const mac = urls[0]
  expect((await request.get(`${mac}/papers`)).status()).toBe(401) // 토큰 없이는 못 본다.

  await page.goto(mac)
  expect(await page.evaluate(() => window.isSecureContext)).toBe(false) // 아이패드의 http와 같은 조건
  await page.getByRole('button', { name: '설정', exact: true }).click()
  // Tailscale 주소는 암호화돼서 경고가 없고, 와이파이의 http 주소에만 뜬다.
  await expect(page.getByLabel('6자리 코드')).toBeVisible()
  await expect(page.getByRole('note')).toHaveCount(isPlainRemote(mac) ? 1 : 0)
  await page.getByLabel('6자리 코드').fill(code)
  await page.getByRole('button', { name: '연결', exact: true }).click()
  await expect(page.getByText('연결했어요.')).toBeVisible()
  await page.keyboard.press('Escape')
  // 연결하면 새로고침 없이 바로 쓸 수 있어야 한다.
  await expect(page.getByText('기기 연결이 필요해요.')).toHaveCount(0)

  await page.getByRole('button', { name: '논문 추가' }).click()
  await page.getByRole('tab', { name: 'PDF 파일' }).click()
  await page
    .getByLabel('PDF 파일 고르기')
    .setInputFiles({ name: 'w.pdf', mimeType: 'application/pdf', buffer: pdf(3) })
  await page.getByRole('button', { name: '이 섹션 분석' }).click()
  await expect(page.locator('mark.hp-term').first()).toBeVisible()

  await page.reload() // 논문 주소를 직접 열어도 화면이 뜬다.
  await expect(page.getByRole('heading', { name: 'A Tiny Study of Widgets' })).toBeVisible()
  await page.getByRole('tab', { name: '원본 PDF' }).click()
  await expect(page.locator('.textLayer span').first()).toBeVisible()
  expect((await request.get(`${mac}/manifest.webmanifest`)).ok()).toBe(true)
})

test('QR 주소로 열면 입력 없이 연결된다', async ({ page, request }) => {
  await request.put(`${LOCAL}/remote-access`, { data: { enabled: true } })
  await expect.poll(() => request.get(`${LOCAL}/health`).then((r) => r.ok(), () => false)).toBe(true)
  const made = await request.post(`${LOCAL}/devices/pairing-code`)
  const { code, urls, qr } = (await made.json()) as { code: string; urls: string[]; qr: string }
  test.skip(urls.length === 0, '사설망 주소가 없는 컴퓨터')
  expect(qr).toContain('data:image/svg+xml')

  await page.goto(`${urls[0]}/#pair=${code}`)
  await expect(page.getByText('연결했어요.')).toBeVisible()
  await expect(page.getByText('기기 연결이 필요해요.')).toHaveCount(0)
  expect(new URL(page.url()).hash).toBe('') // 코드는 주소에 남지 않는다.
  await page.reload()
  await expect(page.getByRole('button', { name: '논문 추가' })).toBeVisible()
  await expect(page.getByText('기기 연결이 필요해요.')).toHaveCount(0)
})
