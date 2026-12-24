import type { APIRequestContext, Page } from '@playwright/test'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

import { API, WEB } from './env'

const BACKEND = fileURLToPath(new URL('../../backend', import.meta.url))

/** 지어낸 글의 PDF. 숫자(쪽 수)나 용지가 다르면 다른 논문으로 등록된다. */
export function pdf(variant: number, format = 'A4'): Buffer {
  const code = `import sys; from tests.pdf_factory import paper_pdf; sys.stdout.buffer.write(paper_pdf(${variant}, '${format}'))`
  return execFileSync('uv', ['run', 'python', '-c', code], { cwd: BACKEND })
}

export function upload(request: APIRequestContext, variant: number, format?: string) {
  return request.post(`${API}/papers/upload`, {
    headers: { Origin: WEB },
    multipart: {
      file: { name: 'w.pdf', mimeType: 'application/pdf', buffer: pdf(variant, format) },
    },
  })
}

export async function openPaper(page: Page, request: APIRequestContext, variant: number) {
  const { id } = (await (await upload(request, variant)).json()) as { id: string }
  await page.goto(`/papers/${id}`)
  return id
}

export const underline = (page: Page) => page.locator('mark.hp-term').first()
