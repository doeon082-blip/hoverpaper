import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'

import { openPaper, underline, upload } from './helpers'

async function violations(page: Page): Promise<string[]> {
  const result = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze()
  return result.violations.map(
    (v) =>
      `${v.id}: ${v.nodes
        .slice(0, 3)
        .map((n) => `${n.html.slice(0, 120)} :: ${n.any[0]?.message ?? v.help}`)
        .join(' | ')}`,
  )
}

for (const mode of ['light', 'cream', 'sepia', 'dark', 'mono', 'mono-dark', 'sea', 'blossom', 'contrast']) {
  test(`주요 화면 4개 접근성 위반 0 (${mode})`, async ({ page, request }) => {
    // 색이 바뀌는 중간을 재지 않도록 움직임을 끈다(앱이 이 설정을 따른다).
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.addInitScript((readingMode) => {
      localStorage.setItem('hp.settings', JSON.stringify({ readingMode }))
    }, mode)

    // 라이브러리에 카드가 보이도록 먼저 한 편을 올린다.
    await upload(request, 5)
    await page.goto('/')
    await expect(page.getByRole('button', { name: '논문 추가' })).toBeVisible()
    await expect(page.locator('a[href^="/papers/"]').first()).toBeVisible()
    // 화면 전체에 색 거르개를 쓰는 건 흑백 테마뿐이다. 다른 테마에 걸리면 형광펜 색이 모두 바뀌어 보인다.
    await expect(page.locator('html')).toHaveCSS('filter', mode.startsWith('mono') ? 'grayscale(1)' : 'none')
    expect(await violations(page), '라이브러리').toEqual([])

    await openPaper(page, request, 5)
    const analyze = page.getByRole('button', { name: '이 섹션 분석' })
    await expect(analyze.or(page.getByRole('button', { name: '다시 분석' }))).toBeVisible()
    // 저장된 해설이 늦게 오면 누르려던 단추가 '다시 분석'으로 바뀐다. 그때는 다시 본다.
    await expect(async () => {
      if (await analyze.isVisible()) await analyze.click({ timeout: 1000 })
      await expect(underline(page)).toBeVisible({ timeout: 3000 })
    }).toPass()
    expect(await violations(page), '리더').toEqual([])

    await page.goto('/vocab')
    await expect(page.getByRole('heading', { name: '단어장' })).toBeVisible()
    await expect(page.getByRole('listitem').first()).toBeVisible()
    expect(await violations(page), '단어장').toEqual([])

    await page.goto('/report')
    await expect(page.getByRole('heading', { name: '공부 리포트' })).toBeVisible()
    await expect(page.locator('dl[aria-label="한눈에"]')).toBeVisible()
    expect(await violations(page), '리포트').toEqual([])

    await page.getByRole('button', { name: '설정' }).click()
    await expect(page.getByRole('dialog')).toBeVisible()
    // 열리는 움직임이 끝난 뒤에 대비를 잰다.
    await page.waitForTimeout(400)
    expect(await violations(page), '설정').toEqual([])
  })
}
