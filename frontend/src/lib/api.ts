/** 백엔드 호출은 전부 여기서(동기화는 sync/engine.ts). 컴포넌트는 fetch를 직접 부르지 않는다. */

import { ApiError } from './apiError'
import { deviceId } from './device'
import { MESSAGES } from './messages'
import { defaultServerUrl } from './platform'
import { getSettings } from './settings'
import { setStatus } from '@/sync/status'
import type {
  Device,
  ExplainResult,
  Health,
  Level,
  Paper,
  PaperSummary,
  PhraseEntry,
  QuizItem,
  Readiness,
  ReferenceSummary,
  SearchHit,
  SectionAnalysis,
  StudyCard,
  StudyStats,
  VocabEntry,
} from './types'

export { ApiError }

export function serverUrl(): string {
  return (getSettings().serverUrl || defaultServerUrl()).replace(/\/+$/, '')
}

export function authHeaders(): Record<string, string> {
  const headers: Record<string, string> = { 'X-Device-Id': deviceId() }
  const token = getSettings().token
  if (token) headers.Authorization = `Bearer ${token}`
  return headers
}

interface RequestOptions {
  method?: string
  body?: unknown
  signal?: AbortSignal
}

let onUnauthorized: (() => void) | null = null

/** 서버가 토큰을 거절(401)했을 때 알릴 곳. 클라우드 로그인이 토큰을 새로 받는 데 쓴다. */
export function setUnauthorizedHandler(handler: (() => void) | null): void {
  onUnauthorized = handler
}

export async function rawRequest(path: string, options: RequestOptions = {}): Promise<Response> {
  const headers = authHeaders()
  let body: BodyInit | undefined
  if (options.body instanceof FormData) body = options.body
  else if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json'
    body = JSON.stringify(options.body)
  }
  let response: Response
  try {
    response = await fetch(`${serverUrl()}${path}`, {
      method: options.method ?? 'GET',
      headers,
      body,
      signal: options.signal,
    })
  } catch (error) {
    // 취소·시간 초과는 연결 끊김이 아니다. abort(이유)를 부르면 fetch는 그 이유 그대로 실패한다.
    if (options.signal?.aborted) throw error
    setStatus({ state: 'offline' })
    throw new ApiError(0, 'OFFLINE', MESSAGES.OFFLINE)
  }
  if (!response.ok) {
    if (response.status === 401) onUnauthorized?.()
    let code = 'UNKNOWN'
    let message = ''
    try {
      const detail = ((await response.json()) as { detail?: { code?: string; message?: string } })
        .detail
      code = detail?.code ?? code
      message = detail?.message ?? ''
    } catch {
      // 본문이 JSON이 아니면 기본 문구.
    }
    throw new ApiError(response.status, code, message || MESSAGES[code] || MESSAGES.UNKNOWN)
  }
  return response
}

async function request<T>(path: string, options?: RequestOptions): Promise<T> {
  return (await (await rawRequest(path, options)).json()) as T
}

export const api = {
  health: () => request<Health>('/health'),
  listPapers: () => request<PaperSummary[]>('/papers'),
  getPaper: (id: string) => request<Paper>(`/papers/${encodeURIComponent(id)}`),
  /** 내 목록에서 뺀다(204라 본문이 없다). */
  removePaper: async (id: string) => {
    await rawRequest(`/papers/${encodeURIComponent(id)}`, { method: 'DELETE' })
  },
  /** 새 APK 안내. 낼 것이 없으면 서버가 204를 준다. */
  androidUpdate: async () => {
    const response = await rawRequest('/updates/android.json')
    if (response.status === 204) return null
    return (await response.json()) as { version: string; url: string }
  },
  addArxiv: (url: string) => request<Paper>('/papers', { method: 'POST', body: { url } }),
  uploadPdf: (file: File) => {
    const form = new FormData()
    form.append('file', file)
    return request<Paper>('/papers/upload', { method: 'POST', body: form })
  },
  importMarks: (id: string, file: File) => {
    const form = new FormData()
    form.append('file', file)
    return request<{ found: number; imported: number }>(
      `/papers/${encodeURIComponent(id)}/import-annotations`,
      { method: 'POST', body: form },
    )
  },
  paperFile: async (id: string) =>
    (await rawRequest(`/papers/${encodeURIComponent(id)}/file`)).arrayBuffer(),
  analyze: (id: string, idx: number, level: Level, force = false, signal?: AbortSignal) =>
    request<SectionAnalysis>(`/papers/${encodeURIComponent(id)}/sections/${idx}/analyze`, {
      method: 'POST',
      body: { level, force },
      signal,
    }),
  cachedAnalysis: (id: string, idx: number, level: Level) =>
    request<SectionAnalysis>(
      `/papers/${encodeURIComponent(id)}/sections/${idx}/analysis?level=${level}`,
    ),
  report: (body: { paper_id: string; idx: number; term: string; level: Level; reason?: string }) =>
    request<{ ok: boolean }>('/reports', { method: 'POST', body }),
  vocab: () => request<VocabEntry[]>('/terms/vocab'),
  tidy: (text: string, signal?: AbortSignal) =>
    request<{ todos: string[]; gist: string; points: string[] }>('/tidy', {
      method: 'POST',
      body: { text },
      signal,
    }),
  translate: (text: string, target: 'ko' | 'en', previous = '', signal?: AbortSignal) =>
    request<{ translation: string }>('/translate', {
      method: 'POST',
      body: { text, target, previous },
      signal,
    }),
  explain: (id: string, idx: number, answer: string) =>
    request<ExplainResult>(`/papers/${encodeURIComponent(id)}/sections/${idx}/explain`, {
      method: 'POST',
      body: { answer },
    }),
  dueCards: () => request<StudyCard[]>('/study/due'),
  quiz: () => request<QuizItem[]>('/study/quiz'),
  studyStats: () => request<StudyStats>('/study/stats'),
  phrases: () => request<PhraseEntry[]>('/study/phrases'),
  readiness: (id: string) => request<Readiness>(`/papers/${encodeURIComponent(id)}/readiness`),
  referenceSummary: (id: string, n: number) =>
    request<ReferenceSummary>(`/papers/${encodeURIComponent(id)}/references/${n}?summary=true`),
  search: (query: string) => request<SearchHit[]>(`/search?q=${encodeURIComponent(query)}`),
  pair: (code: string, name: string) =>
    request<{ token: string; device_id: string }>('/pair', { method: 'POST', body: { code, name } }),
  pairingCode: () =>
    request<{ code: string; expires_at: string; urls: string[]; qr: string }>('/devices/pairing-code', {
      method: 'POST',
    }),
  devices: () => request<Device[]>('/devices'),
  revokeDevice: (id: string) =>
    request<{ ok: boolean }>(`/devices/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  remoteAccess: () => request<{ enabled: boolean }>('/remote-access'),
  setRemoteAccess: (enabled: boolean) =>
    request<{ enabled: boolean }>('/remote-access', { method: 'PUT', body: { enabled } }),
  exportFile: async (format: 'md' | 'csv' | 'anki' | 'json') =>
    (await rawRequest(`/export?format=${format}`)).blob(),
  importJson: (data: unknown) =>
    request<{ papers: number; rows: number; skipped: number }>('/import', {
      method: 'POST',
      body: data,
    }),
}
