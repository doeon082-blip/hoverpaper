/** 테스트용 가짜 서버: fetch를 바꿔 끼우고 부른 기록을 남긴다. */

import { vi } from 'vitest'

import type { Paper, SectionAnalysis, Term } from '@/lib/types'
import { db } from '@/sync/db'
import { resetStatus } from '@/sync/status'

export const term = (name: string, extra: Partial<Term> = {}): Term => ({
  term: name,
  kind: 'term',
  short_def: `${name}의 뜻`,
  in_paper: `${name}는 Figure 2에 나온다`,
  analogy: '비유 한 줄',
  evidence: 'We freeze the weights.',
  evidence_ok: true,
  pronunciation: null,
  example: null,
  ...extra,
})

export const PAPER: Paper = {
  id: 'p1',
  source_kind: 'arxiv',
  source_ref: '0000.00000',
  title: 'Widgets',
  authors: ['Kim'],
  license_url: null,
  sections: [
    {
      idx: 0,
      heading: '1 Introduction',
      markdown: 'We freeze the weights and use a low-rank adapter. Later $r$ is small.',
      analyzed: false,
    },
    { idx: 1, heading: '2 Method', markdown: 'The second section text.', analyzed: false },
  ],
  references: [],
  has_file: false,
}

export const analysis = (idx = 0, terms: Term[] = [term('adapter')]): SectionAnalysis => ({
  paper_id: 'p1',
  idx,
  model: 'fake-1',
  provider: 'fake',
  prompt_version: 'v1',
  level: 'normal',
  cache_key: 'k',
  cached: false,
  terms,
  phrases: [],
  question: '왜 얼리는 걸까?',
})

type Handler = (body: unknown, url: URL) => unknown

export interface Call {
  method: string
  path: string
  body: unknown
}

export function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

/** 경로는 'GET /papers/p1'처럼. 없는 경로는 404. offline=true면 연결 실패. */
export function fakeServer(routes: Record<string, Handler> = {}) {
  const state = { offline: false, calls: [] as Call[] }
  const defaults: Record<string, Handler> = {
    'GET /papers/p1': () => PAPER,
    'POST /sync/push': () => ({ applied: 1, rejected: [] }),
    'GET /sync/pull': () => ({ changes: [], next: 0 }),
  }
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: string, init: RequestInit = {}) => {
      if (state.offline) throw new TypeError('연결 실패')
      const url = new URL(input)
      const method = init.method ?? 'GET'
      const body = typeof init.body === 'string' ? (JSON.parse(init.body) as unknown) : init.body
      state.calls.push({ method, path: url.pathname, body })
      const handler = { ...defaults, ...routes }[`${method} ${url.pathname}`]
      if (!handler) return json({ detail: { code: 'NOT_FOUND', message: '없어요' } }, 404)
      const result = await handler(body, url)
      return result instanceof Response ? result : json(result)
    }),
  )
  return state
}

export async function resetLocal(): Promise<void> {
  await Promise.all(db.tables.map((table) => table.clear()))
  resetStatus()
}
