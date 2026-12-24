/** 이 기기의 저장소(IndexedDB). 쓰기는 항상 여기 먼저, 그다음 맥으로 보낸다. */

import Dexie, { type EntityTable } from 'dexie'

import type { Level, Paper, PaperSummary, SectionAnalysis, SyncRow, SyncTable, Term } from '@/lib/types'

export interface LocalRow {
  table: SyncTable
  key: string
  paper_id: string
  row: SyncRow
}

export interface OutboxEntry {
  seq?: number
  table: SyncTable
  key: string
  row: SyncRow
  /** 이 시각 전에는 보내지 않는다(그동안은 되돌릴 수 있다). */
  notBefore?: number
}

export interface PendingAnalysis {
  key: string
  paper_id: string
  idx: number
  level: Level
}

export interface CachedAnalysis {
  key: string
  analysis: SectionAnalysis
}

/** 폰 모델이 만든 낱말 뜻. 서버에 보내지 않는다(맥의 해설이 오면 그것을 먼저 쓴다). */
export interface PhoneNote {
  key: string
  paper_id: string
  term: Term
}

export interface Meta {
  key: string
  value: unknown
}

type Database = Dexie & {
  rows: Dexie.Table<LocalRow, [string, string]>
  outbox: EntityTable<OutboxEntry, 'seq'>
  pending: EntityTable<PendingAnalysis, 'key'>
  analyses: EntityTable<CachedAnalysis, 'key'>
  papers: EntityTable<Paper, 'id'>
  files: EntityTable<{ id: string; data: ArrayBuffer }, 'id'>
  meta: EntityTable<Meta, 'key'>
  /** 맥에 아직 못 올린 PDF. */
  uploads: EntityTable<{ id: string; name: string; data: ArrayBuffer }, 'id'>
  phone: EntityTable<PhoneNote, 'key'>
}

export const db = new Dexie('hoverpaper') as Database
db.version(1).stores({
  rows: '[table+key], table, [table+paper_id]',
  outbox: '++seq, [table+key]',
  pending: 'key',
  analyses: 'key',
  papers: 'id',
  files: 'id',
  meta: 'key',
})
db.version(2).stores({ uploads: 'id' })
db.version(3).stores({ phone: 'key, paper_id' })

/** 서버의 자연 키(repo/base.py SYNC_TABLES)와 같은 규칙. */
export function rowKey(table: SyncTable, row: Record<string, unknown>): string {
  if (table === 'user_term_states') return `${String(row.term)}|${String(row.kind)}`
  if (table === 'reading_progress') return `${String(row.paper_id)}|${String(row.section_idx)}`
  if (table === 'reading_position') return String(row.paper_id)
  return String(row.id)
}

export function analysisKey(paperId: string, idx: number, level: Level): string {
  return `${paperId}:${idx}:${level}`
}

/** 맥이 올리기를 거절한 PDF의 meta 키. 값은 파일 이름. */
export const failedKey = (id: string) => `failed:${id}`

/** 목록에서 뺀 논문의 본문·원본 사본을 이 기기에서 치운다. 표시는 남긴다. */
export async function forgetPaper(id: string): Promise<void> {
  await db.papers.delete(id)
  await db.files.delete(id)
  await db.uploads.delete(id)
  await db.meta.delete(failedKey(id))
  await db.phone.where('paper_id').equals(id).delete()
}

/** 맥에 아직 못 올렸거나 거절당한 PDF를 라이브러리 카드 모양으로. 원본과 필기는 이 기기에만 있다. */
export async function localSummaries(): Promise<PaperSummary[]> {
  const waiting = (await db.uploads.toArray()).map(({ id, name }) => [id, name, '맥에 올리기 대기'])
  const failed = (await db.meta.where('key').startsWith(failedKey('')).toArray()).map((item) => [
    item.key.slice(failedKey('').length),
    String(item.value),
    '맥에 올리지 못함',
  ])
  return [...waiting, ...failed].map(([id, name, note]) => ({
    id,
    source_kind: 'pdf',
    source_ref: name,
    title: name.replace(/\.pdf$/i, ''),
    authors: [note],
    section_count: 1,
    read_count: 0,
    added_at: new Date().toISOString(),
    last_read_at: null,
  }))
}

/** 라이브러리를 끊긴 상태에서도 보여 주려고 마지막 목록을 담아 둔다. */
export async function cacheList(list: PaperSummary[]): Promise<void> {
  await db.meta.put({ key: 'library', value: list })
}

export async function cachedList(): Promise<PaperSummary[] | undefined> {
  return (await db.meta.get('library'))?.value as PaperSummary[] | undefined
}
