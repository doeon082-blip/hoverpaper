/**
 * 체험판: 서버 없이 브라우저 안에서 API를 흉내 낸다(정적 호스팅 주소 하나로 써 보게).
 * 설명은 로컬 모델이 미리 만든 것이고, 표시·상태·복습 기록은 이 브라우저(IndexedDB)에만 남는다.
 */

import { termKey } from '@/lib/highlight'
import type {
  Paper,
  PaperSummary,
  PhraseEntry,
  QuizItem,
  SearchHit,
  SectionAnalysis,
  StudyCard,
  StudyStats,
  SyncRow,
  SyncTable,
  Term,
  VocabEntry,
} from '@/lib/types'
import { db, rowKey } from '@/sync/db'

import recorded from './data.json'
import samplePdf from './sample.pdf?url'
import samplePdf2 from './sample2.pdf?url'

export const DEMO_ORIGIN = 'https://demo.invalid'

interface Recorded {
  file: string
  paper: Paper
  analyses: SectionAnalysis[]
}
const PAPERS = recorded as unknown as Recorded[]
const FILES: Record<string, string> = { 'sample.pdf': samplePdf, 'sample2.pdf': samplePdf2 }
const DAY = 86_400_000
const BLOCKED = '체험판에서는 안 돼요. 설치해서 쓰면 내 논문으로 할 수 있어요.'

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
const fail = (status: number, code: string, message: string) =>
  json({ detail: { code, message } }, status)

async function rows(table: SyncTable): Promise<SyncRow[]> {
  const found = await db.rows.where('table').equals(table).toArray()
  return found.map((r) => r.row).filter((r) => !r.deleted_at)
}

/** 방문자가 '분석'을 누른 섹션만 단어장·복습에 넣는다(설치판과 같은 흐름). */
async function seen(): Promise<{ item: Recorded; analysis: SectionAnalysis }[]> {
  const opened = new Set((await db.analyses.toArray()).map((a) => a.analysis.cache_key))
  return PAPERS.flatMap((item) =>
    item.analyses.filter((a) => opened.has(a.cache_key)).map((analysis) => ({ item, analysis })),
  )
}

async function states(): Promise<Map<string, SyncRow>> {
  return new Map((await rows('user_term_states')).map((r) => [termKey(String(r.term)), r]))
}

async function vocabulary(): Promise<VocabEntry[]> {
  const known = await states()
  const found = new Map<string, VocabEntry>()
  for (const { item, analysis } of await seen()) {
    for (const term of analysis.terms) {
      const key = termKey(term.term)
      const titles = new Set(found.get(key)?.paper_titles ?? [])
      titles.add(item.paper.title)
      found.set(key, {
        ...term,
        evidence: term.evidence_ok ? term.evidence : '',
        state: (known.get(key)?.state as VocabEntry['state']) ?? null,
        paper_count: titles.size,
        paper_titles: [...titles],
      })
    }
  }
  return [...found.values()].sort((a, b) => a.term.localeCompare(b.term))
}

/** 복습 간격은 간단히: 다시 → 바로, 어려움 → 1일, 알맞음 → 3일(설치판은 FSRS). */
async function dueCards(): Promise<StudyCard[]> {
  const log = (await rows('review_log')).sort((a, b) =>
    String(a.reviewed_at).localeCompare(String(b.reviewed_at)),
  )
  const last = new Map(log.map((r) => [`${termKey(String(r.term))}|${String(r.kind)}`, r]))
  const wait = { again: 0, hard: DAY, good: 3 * DAY }
  return (await vocabulary())
    .filter((v) => v.state === 'fuzzy' || v.state === 'unknown')
    .filter((v) => {
      const row = last.get(`${termKey(v.term)}|${v.kind}`)
      if (!row) return true
      const after = wait[row.grade as keyof typeof wait] ?? 0
      return Date.parse(String(row.reviewed_at)) + after <= Date.now()
    })
    .map((v) => ({
      term: termKey(v.term),
      kind: v.kind,
      front: v.term,
      back: v.short_def,
      detail: v.in_paper,
      paper_id: null,
      paper_title: v.paper_titles[0] ?? '',
      section_idx: null,
      wrong_answer: null,
      due_at: null,
    }))
}

async function quiz(): Promise<QuizItem[]> {
  const words = (await vocabulary()).filter((v) => v.short_def && v.state !== 'known')
  const meanings = [...new Set(words.map((w) => w.short_def))]
  if (meanings.length < 4) return []
  return words.slice(0, 10).map((word, n) => {
    const wrong = meanings.filter((m) => m !== word.short_def)
    const choices = [0, 1, 2].map((i) => wrong[(n + i) % wrong.length])
    const answer = n % 4
    choices.splice(answer, 0, word.short_def)
    return { term: word.term, kind: word.kind, choices, answer, paper_title: word.paper_titles[0] }
  })
}

async function stats(): Promise<StudyStats> {
  const log = await rows('review_log')
  const today = new Date().toDateString()
  const read = await rows('reading_progress')
  return {
    question_accuracy: null,
    days_to_known: null,
    retention: log.length ? log.filter((r) => r.grade !== 'again').length / log.length : null,
    streak: log.length ? 1 : 0,
    sections_today: read.filter((r) => new Date(String(r.read_at)).toDateString() === today).length,
  }
}

async function phrases(): Promise<PhraseEntry[]> {
  const found = new Map<string, PhraseEntry>()
  for (const { item, analysis } of await seen()) {
    for (const p of analysis.phrases) {
      found.set(p.phrase, { ...p, id: p.phrase, paper_id: item.paper.id, paper_title: item.paper.title })
    }
  }
  return [...found.values()]
}

async function search(query: string): Promise<SearchHit[]> {
  const needle = query.toLowerCase()
  const titles = new Map(PAPERS.map((p) => [p.paper.id, p.paper.title]))
  const hit = (kind: SearchHit['kind'], id: string, paper: string, text: string): SearchHit => ({
    kind,
    ref_id: id,
    paper_id: paper,
    paper_title: titles.get(paper) ?? '',
    text,
    section_idx: null,
    page: null,
  })
  const marks = (await rows('annotations')).map((r) => {
    const note = (r.geometry as { text?: string }).text
    const text = r.kind === 'note' ? (note ?? '') : String(r.quote ?? '')
    return hit(r.kind === 'note' ? 'note' : 'highlight', r.id, String(r.paper_id), text)
  })
  const words = (await seen()).flatMap(({ item, analysis }) =>
    analysis.terms.map((t: Term) =>
      hit('term', t.term, item.paper.id, `${t.term} — ${t.short_def}`),
    ),
  )
  return [...marks, ...words].filter((h) => h.text.toLowerCase().includes(needle))
}

async function summaries(): Promise<PaperSummary[]> {
  const read = await rows('reading_progress')
  const places = await rows('reading_position')
  return PAPERS.map(({ paper }) => {
    const done = read.filter((r) => r.paper_id === paper.id)
    // 마지막으로 읽은 때: 섹션을 옮긴 때와 섹션을 다 읽은 때 중 늦은 것.
    const times = [
      ...done.map((r) => Date.parse(String(r.read_at))),
      ...places.filter((r) => r.paper_id === paper.id).map((r) => Number.parseInt(r.updated_at, 10)),
    ].filter(Number.isFinite)
    return {
      id: paper.id,
      source_kind: paper.source_kind,
      source_ref: paper.source_ref,
      title: paper.title,
      authors: paper.authors,
      section_count: paper.sections.length,
      read_count: done.length,
      added_at: '2026-12-24T00:00:00Z',
      last_read_at: times.length ? new Date(Math.max(...times)).toISOString() : null,
    }
  })
}

async function exportFile(format: string): Promise<Response> {
  if (format === 'json') {
    return json({ demo: true, rows: await db.rows.toArray(), analyses: await db.analyses.toArray() })
  }
  const words = await vocabulary()
  const line = (v: VocabEntry) =>
    format === 'md'
      ? `- **${v.term}**: ${v.short_def}`
      : format === 'csv'
        ? `"${v.term.replaceAll('"', '""')}","${v.short_def.replaceAll('"', '""')}"`
        : `${v.term}\t${v.short_def}`
  return new Response(words.map(line).join('\n'))
}

async function restore(data: unknown): Promise<Response> {
  const backup = data as { demo?: boolean; rows?: unknown[]; analyses?: unknown[] }
  if (!backup?.demo || !Array.isArray(backup.rows) || !Array.isArray(backup.analyses)) {
    return fail(422, 'BAD_FILE', '체험판에서 내려받은 전체 JSON 파일을 골라 주세요.')
  }
  const restored = backup.rows as { table: SyncTable; row: SyncRow; paper_id: string }[]
  await db.rows.bulkPut(restored.map((r) => ({ ...r, key: rowKey(r.table, r.row) })))
  await db.analyses.bulkPut(backup.analyses as never[])
  return json({ papers: PAPERS.length, rows: restored.length, skipped: 0 })
}

export async function handle(url: URL, method: string, body: unknown): Promise<Response> {
  const parts = url.pathname.split('/').filter(Boolean)
  const [head, id, sub, idx, action] = parts
  if (head === 'health') {
    return json({ status: 'ok', mode: 'local', llm_provider: '미리 만든 설명', model: 'qwen3.5:9b', llm_ready: true })
  }
  if (head === 'sync') {
    // 기록은 이미 이 브라우저에 있다. 받았다고만 답한다.
    if (id === 'push') return json({ applied: (body as { changes: unknown[] }).changes.length, rejected: [] })
    return json({ changes: [], next: Number(url.searchParams.get('since') ?? 0) })
  }
  if (head === 'papers') {
    if (!id) return method === 'GET' ? json(await summaries()) : fail(400, 'DEMO', BLOCKED)
    const item = PAPERS.find((p) => p.paper.id === id)
    if (method === 'DELETE' || !item) {
      return item ? fail(400, 'DEMO', BLOCKED) : fail(404, 'NOT_FOUND', '논문을 찾을 수 없어요.')
    }
    if (!sub) return json(item.paper)
    if (sub === 'file') return new Response(await (await fetch(FILES[item.file])).arrayBuffer())
    if (sub === 'readiness') return json({ percent: 0, first_concepts: [] })
    if (sub === 'sections' && (action === 'analyze' || action === 'analysis')) {
      const found = item.analyses.find((a) => a.idx === Number(idx))
      // 저장된 해설 조회(GET)는 '아직 없음'으로: 방문자가 직접 분석을 눌러 보게.
      if (!found || action === 'analysis') return fail(404, 'NOT_FOUND', '')
      await new Promise((done) => setTimeout(done, 600))
      return json(found)
    }
    return fail(400, 'DEMO', BLOCKED)
  }
  if (head === 'terms' && id === 'vocab') return json(await vocabulary())
  if (head === 'study') {
    if (id === 'due') return json(await dueCards())
    if (id === 'quiz') return json(await quiz())
    if (id === 'stats') return json(await stats())
    if (id === 'phrases') return json(await phrases())
  }
  if (head === 'search') return json(await search(url.searchParams.get('q') ?? ''))
  if (head === 'reports') return json({ ok: true })
  if (head === 'export') return exportFile(url.searchParams.get('format') ?? 'md')
  if (head === 'import') return restore(body)
  return fail(400, 'DEMO', BLOCKED)
}
