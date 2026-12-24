import { expect, test, type Page } from '@playwright/test'

import { API, WEB } from './env'
import { openPaper, pdf, underline, upload } from './helpers'

const analyzeButton = '이 섹션 분석'

/** '이해 상태'가 담긴 보내기 요청이 끝날 때까지. 클릭하기 전에 불러야 한다. */
const pushOf = (page: Page) =>
  page.waitForResponse(
    (r) =>
      r.url().endsWith('/sync/push') &&
      r.ok() &&
      (r.request().postData() ?? '').includes('user_term_states'),
  )

test('첫 사용: 앱 열기에서 샘플 논문의 밑줄까지 동작 3번 이하', async ({ page, request }) => {
  // 테스트는 arXiv를 부르지 않는다. 샘플 요청은 지어낸 PDF를 올린 결과로 바꿔 준다.
  // 다른 테스트가 올린 논문이 있어도 '처음 켠 화면'(빈 목록)부터 시작한다.
  let added = false
  await page.route(`${API}/papers`, async (route) => {
    const method = route.request().method()
    if (method === 'GET' && !added) {
      return route.fulfill({ json: [], headers: { 'Access-Control-Allow-Origin': WEB } })
    }
    if (method !== 'POST') return route.fallback()
    added = true
    await route.fulfill({ response: await upload(request, 0) })
  })
  await page.goto('/')
  await page.getByRole('button', { name: '샘플: LoRA' }).click()
  await page.getByRole('button', { name: analyzeButton }).click()
  await expect(underline(page)).toBeVisible()
})

test('논문 등록 → 분석 → 알아를 누르면 밑줄이 사라지고 동기화된다', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: '논문 추가' }).click()
  await page.getByRole('tab', { name: 'PDF 파일' }).click()
  await page
    .getByLabel('PDF 파일 고르기')
    .setInputFiles({ name: 'w.pdf', mimeType: 'application/pdf', buffer: pdf(1) })
  await page.getByRole('button', { name: analyzeButton }).click()
  const word = await underline(page).innerText()
  await underline(page).click()
  const pushed = pushOf(page)
  await page
    .getByRole('group', { name: '이해 상태' })
    .first()
    .getByRole('button', { name: '알아' })
    .click()
  await pushed
  await expect(page.locator('mark.hp-term', { hasText: new RegExp(`^${word}$`, 'i') })).toHaveCount(0)
  await expect(page.getByRole('button', { name: '동기화됨' })).toBeVisible({ timeout: 15_000 })
})

test('원본 PDF에 펜으로 밑줄 → 헷갈려에 담긴다', async ({ page, request }) => {
  await openPaper(page, request, 2)
  await page.getByRole('tab', { name: '원본 PDF' }).click()
  const line = page.locator('.textLayer span', { hasText: 'original weights' }).first()
  await expect(line).toBeVisible()
  await page.getByRole('toolbar').getByRole('button', { name: '펜', exact: true }).click()
  await line.scrollIntoViewIfNeeded()
  const box = (await line.boundingBox())!
  // 글자 층의 폭이 그림의 줄 폭(A4 210mm 중 188mm)과 맞아야 밑줄이 제자리에 온다.
  const canvas = (await page.locator('canvas').first().boundingBox())!
  expect(box.width / canvas.width).toBeCloseTo(188 / 210, 2)
  const y = box.y + box.height + 1
  await page.mouse.move(box.x + 1, y)
  await page.mouse.down()
  await page.mouse.move(box.x + box.width * 0.9, y, { steps: 20 })
  await page.mouse.up()
  await expect(page.getByTestId('stroke')).toHaveCount(1)
  await expect(page.getByText(/'헷갈려'에 담았어요/)).toBeVisible()
  await page.getByRole('button', { name: '취소' }).click()
  await expect(page.getByTestId('stroke')).toHaveCount(0)
})

test('원본 PDF를 보면 읽던 섹션·누른 섹션의 자리가 나온다', async ({ page, request }) => {
  await openPaper(page, request, 7)
  const section = (name: string) => page.getByRole('button', { name })
  const heading = (name: string) => page.locator('.textLayer span', { hasText: name }).first()
  // 본문에서 읽던 섹션(2쪽)으로 넘어간다.
  await section('3 Results').click()
  await page.getByRole('tab', { name: '원본 PDF' }).click()
  await expect(heading('3 Results')).toBeInViewport()
  // PDF를 보는 중에 다른 섹션을 누르면 그 자리로 간다.
  await section('1 Introduction').click()
  await expect(heading('1 Introduction')).toBeInViewport()
  await section('3 Results').click()
  await expect(heading('3 Results')).toBeInViewport()
})

test('A4가 아닌 PDF도 아직 안 그린 쪽의 자리를 실제 크기로 잡는다', async ({ page, request }) => {
  const { id } = (await (await upload(request, 12, 'letter')).json()) as { id: string }
  await page.goto(`/papers/${id}`)
  await page.getByRole('tab', { name: '원본 PDF' }).click()
  const pages = page.locator('[data-page]')
  await expect(pages).toHaveCount(14)
  await expect(page.locator('.textLayer span').first()).toBeVisible()
  // 마지막 쪽은 멀어서 아직 안 그렸다. 그래도 US 규격(11/8.5) 비율이어야 건너뛰어 갔을 때 안 밀린다.
  await expect(pages.last().locator('.textLayer span')).toHaveCount(0)
  const box = (await pages.last().boundingBox())!
  expect(box.height / box.width).toBeCloseTo(11 / 8.5, 2)
})

test('새 기능이 없는 조금 지난 브라우저에서도 원본 PDF가 보인다', async ({ page, request }) => {
  // 지난 안드로이드 WebView·아이패드처럼 pdf.js 최신 빌드가 쓰는 기능을 앱보다 먼저 지운다.
  await page.addInitScript(() => {
    for (const [target, name] of [
      [Map.prototype, 'getOrInsertComputed'],
      [WeakMap.prototype, 'getOrInsertComputed'],
      [Math, 'sumPrecise'],
      [Uint8Array.prototype, 'toHex'],
      [Uint8Array, 'fromBase64'],
    ] as const)
      Reflect.deleteProperty(target, name)
  })
  await openPaper(page, request, 5)
  await page.getByRole('tab', { name: '원본 PDF' }).click()
  await expect(page.locator('.textLayer span', { hasText: 'original weights' }).first()).toBeVisible()
})

test('끊긴 동안 분석 요청은 대기하고, 다시 연결되면 완료된다', async ({ page, context, request }) => {
  await openPaper(page, request, 3)
  await expect(page.getByRole('button', { name: analyzeButton })).toBeVisible()
  await context.setOffline(true)
  await expect(page.getByRole('button', { name: /맥 연결 안 됨/ })).toBeVisible({ timeout: 3_000 })
  await page.getByRole('button', { name: analyzeButton }).click()
  await expect(page.getByText(/분석 대기 중/).filter({ visible: true })).toBeVisible()
  await context.setOffline(false)
  await expect(underline(page)).toBeVisible({ timeout: 15_000 })
  await expect(page.getByRole('button', { name: '동기화됨' })).toBeVisible({ timeout: 15_000 })
})

test('두 브라우저: 한쪽에서 고른 상태가 다른 쪽 단어장에 보인다', async ({ browser, request }) => {
  const first = await browser.newContext({ baseURL: WEB })
  const second = await browser.newContext({ baseURL: WEB })
  const one = await first.newPage()
  await openPaper(one, request, 4)
  await one.getByRole('button', { name: analyzeButton }).click()
  const word = (await underline(one).innerText()).toLowerCase()
  const english = (await underline(one).getAttribute('class'))!.includes('hp-english')
  await underline(one).click()
  // 화면의 '동기화됨'은 보내기 전 잠깐에도 보일 수 있어, 실제 전송 응답을 기다린다.
  const pushed = pushOf(one)
  await one
    .getByRole('group', { name: '이해 상태' })
    .first()
    .getByRole('button', { name: '몰라' })
    .click()
  await pushed

  const two = await second.newPage()
  await two.goto('/vocab')
  if (english) await two.getByRole('tab', { name: '영어 단어' }).click()
  await two.getByRole('group', { name: '상태 필터' }).getByRole('button', { name: '몰라' }).click()
  await expect(two.getByRole('listitem').filter({ hasText: new RegExp(word, 'i') })).toBeVisible({
    timeout: 15_000,
  })
  await first.close()
  await second.close()
})
