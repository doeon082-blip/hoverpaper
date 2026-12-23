/** 백엔드 응답과 동기화 행의 모양. 이름은 backend/app/models.py와 같다. */

export type TermKind = 'term' | 'english'
export type KnowState = 'known' | 'fuzzy' | 'unknown'
export type Level = 'easy' | 'normal' | 'deep'
export type StateSource = 'button' | 'pen'

export interface Section {
  idx: number
  heading: string
  markdown: string
  analyzed: boolean
}

export interface Paper {
  id: string
  source_kind: 'arxiv' | 'pdf'
  source_ref: string
  title: string
  authors: string[]
  license_url: string | null
  sections: Section[]
  references: string[]
  has_file: boolean
}

export interface PaperSummary {
  id: string
  source_kind: 'arxiv' | 'pdf'
  source_ref: string
  title: string
  authors: string[]
  section_count: number
  read_count: number
  added_at: string
  last_read_at: string | null
}

export interface Term {
  term: string
  kind: TermKind
  short_def: string
  in_paper: string
  analogy: string | null
  evidence: string
  evidence_ok: boolean
  pronunciation: string | null
  example: string | null
}

export interface Phrase {
  phrase: string
  meaning: string
  example: string | null
}

export interface SectionAnalysis {
  paper_id: string
  idx: number
  model: string
  provider: string
  prompt_version: string
  level: Level
  cache_key: string
  cached: boolean
  terms: Term[]
  phrases: Phrase[]
  question: string | null
}

export interface VocabEntry {
  term: string
  kind: TermKind
  short_def: string
  in_paper: string
  state: KnowState | null
  paper_count: number
  paper_titles: string[]
}

export interface Device {
  id: string
  name: string
  created_at: string
  last_seen_at: string | null
  revoked_at: string | null
}

export interface Health {
  status: string
  mode: 'local' | 'supabase'
  llm_provider: string
  model: string
  llm_ready: boolean
}

// ---- 동기화 행 ----
export type SyncTable =
  | 'annotations'
  | 'user_term_states'
  | 'reading_progress'
  | 'reading_position'
  | 'review_log'
  | 'phrases'

export interface SyncRow {
  id: string
  updated_at: string
  device_id: string
  deleted_at: string | null
  [column: string]: unknown
}

/** 0~1 비율 좌표. 화면 크기가 달라도 같은 자리를 가리킨다. */
export type Rect = [x0: number, y0: number, x1: number, y1: number]
export type StrokePoint = [x: number, y: number, pressure: number]

export interface NoteGeometry {
  x: number
  y: number
  text: string
}

export interface Annotation extends SyncRow {
  paper_id: string
  page: number
  kind: 'highlight' | 'ink' | 'note'
  color: string | null
  quote: string | null
  geometry: Rect[] | StrokePoint[] | NoteGeometry
  source: 'app' | 'import'
}

export interface TermStateRow extends SyncRow {
  term: string
  kind: TermKind
  state: KnowState
  source: StateSource
}
