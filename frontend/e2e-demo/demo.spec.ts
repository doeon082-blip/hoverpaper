import { chromium, expect, test, type Page } from '@playwright/test'

const URL = 'http://127.0.0.1:4913/'

test('체험판: 분석 → 몰라 → 브라우저를 껐다 켜도 남고 → 복습', async ({ browserName }, info) => {
  test.skip(browserName !== 'chromium', '디스크 프로필 검사는 크롬만')
  const profile = info.outputPath('profile') // 디스크에 남는 브라우저 프로필
  const problems: string[] = []
  const open = async () => {
    const context = await chromium.launchPersistentContext(profile)
    const page: Page = context.pages()[0] ?? (await context.newPage())
    page.on('pageerror', (error) => problems.push(error.message))
    return { context, page }
  }

  let { context, page } = await open()
  await page.goto(URL)
  await expect(page.getByRole('note')).toContainText('체험판')
  await page.getByRole('link', { name: /Spaced Review/ }).first().click()
  await page.getByRole('button', { name: '알겠어요' }).click()
  // 체험판은 밑줄이 바로 보인다.
  await page.locator('mark.hp-term[role="button"]').first().click()
  await page.getByRole('button', { name: '몰라', exact: true }).first().click()
  await page.getByRole('tab', { name: '원본 PDF' }).click()
  await expect(page.locator('.textLayer span').first()).toBeVisible()
  // 5초쯤 머물면 '읽음'이 된다.
  await expect(page.getByRole('navigation', { name: '목차' })).toContainText('읽음', { timeout: 10_000 })
  await page.waitForTimeout(3000) // 동기화가 한 번 돈다.
  await context.close() // 브라우저를 완전히 끈다.

  ;({ context, page } = await open())
  await page.goto(URL)
  await expect(page.getByText('복습할 카드 1장')).toBeVisible()
  await expect(page.getByText('이어 읽기')).toBeVisible() // 읽은 곳도 남는다.
  await page.getByRole('link', { name: '복습하기' }).click()
  await page.getByRole('button', { name: '떠올렸어 · 답 보기' }).click()
  await page.getByRole('button', { name: '알맞음' }).click()
  await expect(page.getByText('오늘 몫은 끝!', { exact: false })).toBeVisible()
  await page.getByRole('link', { name: '단어장' }).click()
  await expect(page.getByRole('group', { name: '상태 필터' })).toContainText('몰라1')
  // 놀이: 낱말을 고르고 그 뜻을 누르면 맞힘.
  await page.getByRole('link', { name: '놀이' }).click()
  const game = page.getByRole('region', { name: '짝 맞추기' })
  const word = game.getByRole('list', { name: '낱말' }).getByRole('button').first()
  await word.click()
  const meanings = game.getByRole('list', { name: '뜻' }).getByRole('button')
  for (let i = 0; i < 5 && (await word.isEnabled()); i += 1) await meanings.nth(i).click()
  await expect(word).toBeDisabled()
  // 받아쓰기: 틀리게 쓰면 정답을 알려 준다.
  await page.getByRole('tab', { name: '받아쓰기' }).click()
  await page.getByRole('textbox', { name: '들은 낱말' }).fill('zzz')
  await page.getByRole('button', { name: '확인' }).click()
  await expect(page.getByRole('status').filter({ hasText: '정답은' })).toBeVisible()
  // 빈칸 채우기: 보기를 누르면 맞았는지 알려 준다.
  await page.getByRole('tab', { name: '빈칸 채우기' }).click()
  const cloze = page.getByRole('region', { name: '빈칸 채우기' })
  await expect(cloze).toContainText('_____')
  await cloze.getByRole('list', { name: '보기' }).getByRole('button').first().click()
  await expect(cloze.getByRole('status')).toBeVisible()
  // 공부 리포트: 앞에서 읽고 표시한 것이 모인다.
  await page.goto(`${URL}#/report`)
  const numbers = page.locator('dl[aria-label="한눈에"]')
  await expect(numbers).toContainText('읽은 섹션1개')
  await expect(numbers).toContainText('복습한 카드1장')
  await expect(page.getByRole('region', { name: '아직 헷갈리는 낱말' })).toContainText('몰라')
  await expect(page.getByRole('button', { name: '메일로 보내기' })).toBeVisible()
  await page.getByRole('link', { name: '단어장' }).click()
  await page.reload() // 정적 호스팅에서 새로고침해도 같은 화면.
  await expect(page.getByRole('heading', { name: '단어장' })).toBeVisible()
  await context.close()
  expect(problems).toEqual([])
})
