import { expect, test, type Page } from '@playwright/test'

const URL = 'http://127.0.0.1:4913/'

/** selector 안에서 needle이 든 nth번째 자리의 화면 사각형. */
function boxOf(page: Page, selector: string, needle: string, nth = 0) {
  return page.locator(selector).first().evaluate(
    (root, [needle, nth]) => {
      const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
      let seen = 0
      for (let node = walker.nextNode() as Text | null; node; node = walker.nextNode() as Text | null) {
        for (let at = node.data.indexOf(needle); at >= 0; at = node.data.indexOf(needle, at + 1)) {
          if (seen++ < nth) continue
          const range = document.createRange()
          range.setStart(node, at)
          range.setEnd(node, at + needle.length)
          const { left, top, width, height } = range.getBoundingClientRect()
          return { left, top, width, height }
        }
      }
      throw new Error(`${needle} 없음`)
    },
    [needle, nth] as const,
  )
}

/** 마우스로 왼쪽 끝에서 오른쪽 끝까지 끈다. */
async function drag(page: Page, from: { left: number; top: number; height: number }, to: number) {
  const y = from.top + from.height / 2
  await page.mouse.move(from.left + 0.5, y)
  await page.mouse.down()
  await page.mouse.move(to - 0.5, y, { steps: 8 })
  await page.mouse.up()
}

const painted = (page: Page, color: string) =>
  page.evaluate((name) => {
    const found = CSS.highlights.get(name)
    return found ? [...found].map((r) => ({ text: r.toString(), left: r.getClientRects()[0]!.left })) : []
  }, `hp-${color}`)

async function openSample(page: Page) {
  await page.goto(URL)
  await page.getByRole('link', { name: /Spaced Review/ }).first().click()
  await page.getByRole('button', { name: '알겠어요' }).click()
  await expect(page.locator('[data-prose]')).toContainText('We explain why')
}

test('본문 형광펜: 고른 자리만 칠하고, 겹치면 하나가 되고, 누르면 지워진다', async ({ page }) => {
  await openSample(page)
  const bar = page.getByRole('toolbar', { name: '고른 글 칠하기' })

  // 둘째 'the'를 칠하면 둘째 자리에 칠해진다.
  const second = await boxOf(page, '[data-prose]', 'the', 1)
  await drag(page, second, second.left + second.width)
  await bar.getByRole('button', { name: '노랑 형광펜' }).click()
  await expect.poll(async () => (await painted(page, 'yellow')).map((r) => r.text)).toEqual(['the'])
  expect(Math.abs((await painted(page, 'yellow'))[0]!.left - second.left)).toBeLessThan(2)

  // 겹쳐 칠하면 하나로 합쳐지고 새 색이 된다.
  const first = await boxOf(page, '[data-prose]', 'We explain')
  await drag(page, first, first.left + first.width)
  await bar.getByRole('button', { name: '초록 형광펜' }).click()
  await expect(page.getByText('내 표시 2개')).toBeVisible()
  const overlap = await boxOf(page, '[data-prose]', 'explain why')
  await drag(page, overlap, overlap.left + overlap.width)
  await expect(bar.getByRole('button', { name: '지우기' })).toBeVisible()
  await bar.getByRole('button', { name: '분홍 형광펜' }).click()
  await expect(page.getByText('내 표시 2개')).toBeVisible()
  await expect.poll(async () => (await painted(page, 'pink')).map((r) => r.text)).toEqual(['We explain why'])
  expect(await painted(page, 'green')).toEqual([])

  // 칠한 곳을 누르면 '지우기'가 뜬다.
  await page.mouse.click(overlap.left + 8, overlap.top + overlap.height / 2)
  await bar.getByRole('button', { name: '지우기' }).click()
  await expect(page.getByText('내 표시 1개')).toBeVisible()
  await expect(bar).toBeHidden()
  expect(await painted(page, 'pink')).toEqual([])
})

test('원본 PDF 형광펜: 겹치면 하나가 되고, 누르면 지워진다', async ({ page }) => {
  await openSample(page)
  await page.getByRole('tab', { name: '원본 PDF' }).click()
  const layer = '[data-page="1"] .textLayer'
  await expect(page.locator(`${layer} span`).first()).toBeVisible()
  await page.getByRole('button', { name: '형광펜', exact: true }).click()
  const marks = page.getByTestId('highlight')

  const left = await boxOf(page, layer, 'We explain why')
  await drag(page, left, left.left + left.width)
  await expect(marks).toHaveCount(1)
  const right = await boxOf(page, layer, 'explain why spaced')
  await page.getByRole('button', { name: '분홍 색' }).click()
  await drag(page, right, right.left + right.width)
  // 저장이 끝나면 두 곳을 덮는 하나만 남는다.
  const width = async () => ((await marks.count()) === 1 ? (await marks.boundingBox())!.width : 0)
  await expect.poll(width).toBeGreaterThan(left.width + 20)
  await expect(page.getByText('내 표시 1개')).toBeVisible()

  // 읽기 도구에서도 칠한 곳을 누르면 지울 수 있다.
  await page.getByRole('button', { name: '읽기', exact: true }).click()
  const now = (await marks.boundingBox())! // 색 버튼이 사라지면서 화면이 올라간다.
  await page.mouse.click(now.x + 10, now.y + now.height / 2)
  await page.getByRole('button', { name: '지우기', exact: true }).click()
  await expect(marks).toHaveCount(0)
})

test('원본 PDF 메모: 겹쳐 쌓이지 않고, 지우개로도 지워진다', async ({ page }) => {
  await openSample(page)
  await page.getByRole('tab', { name: '원본 PDF' }).click()
  await expect(page.locator('[data-page="1"] .textLayer span').first()).toBeVisible()
  await page.getByRole('button', { name: '메모', exact: true }).click()
  const marks = page.getByRole('button', { name: /^메모: / })
  const sheet = page.getByRole('dialog', { name: '메모' })

  const box = (await page.locator('[data-page="1"]').boundingBox())!
  await page.mouse.click(box.x + box.width / 2, box.y + 120)
  await sheet.getByLabel('메모 내용').fill('다시 볼 곳')
  // 저장이 끝나기 전에 두 번 눌러도 하나만 생긴다.
  await sheet.getByRole('button', { name: '저장' }).evaluate((button: HTMLElement) => {
    button.click()
    button.click()
  })
  await expect(sheet).toBeHidden()
  await expect(marks).toHaveCount(1)

  // 같은 자리를 다시 누르면 새 메모가 아니라 그 메모가 열린다.
  const mark = (await marks.boundingBox())!
  await page.mouse.click(mark.x + mark.width / 2 + 6, mark.y + mark.height / 2)
  await expect(sheet.getByLabel('메모 내용')).toHaveValue('다시 볼 곳')
  await page.keyboard.press('Escape')
  await expect(marks).toHaveCount(1)

  await page.getByRole('button', { name: '지우개', exact: true }).click()
  const now = (await marks.boundingBox())!
  await page.mouse.click(now.x + now.width / 2, now.y + now.height / 2)
  await expect(marks).toHaveCount(0)
})

