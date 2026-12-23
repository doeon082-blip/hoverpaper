/** 백엔드 응답과 동기화 행의 모양. 이름은 backend/app/models.py와 같다. */

export type TermKind = 'term' | 'english'
export type KnowState = 'known' | 'fuzzy' | 'unknown'
export type Level = 'easy' | 'normal' | 'deep'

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
  /** 상태를 저장하는 정식 이름(약어 → 원어). 없으면 term. */
  key?: string | null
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
  /** 다른 논문에서 헷갈렸던 낱말(예전에 저장한 해설에는 없다). */
  recall?: RecallNote[]
}

export interface VocabEntry {
  term: string
  /** 상태를 저장하는 정식 이름(약어 → 원어). */
  key?: string | null
  kind: TermKind
  short_def: string
  in_paper: string
  analogy?: string | null
  pronunciation?: string | null
  example?: string | null
  evidence?: string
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

// ---- 공부 ----
export interface RecallNote {
  term: string
  state: KnowState
  paper_id: string
  paper_title: string
}

export type ReviewKind = TermKind | 'phrase' | 'question'
export type Grade = 'again' | 'hard' | 'good'

export interface ExplainResult {
  feedback: {
    kind: 'good' | 'missing' | 'wrong'
    text: string
    evidence: string
    evidence_ok: boolean
  }[]
  evidence: string[]
}

export interface StudyCard {
  term: string
  kind: ReviewKind
  front: string
  back: string
  detail: string
  paper_id: string | null
  paper_title: string
  section_idx: number | null
  wrong_answer: string | null
  due_at: string | null
}

export interface QuizItem {
  term: string
  /** 상태를 저장하는 정식 이름(약어 → 원어). */
  key?: string | null
  kind: TermKind
  choices: string[]
  answer: number
  paper_title: string
}

export interface StudyStats {
  question_accuracy: number | null
  days_to_known: number | null
  retention: number | null
  streak: number
  sections_today: number
}

export interface PhraseEntry {
  id: string
  phrase: string
  meaning: string
  example: string | null
  paper_id: string | null
  paper_title: string
}

export interface Readiness {
  percent: number
  first_concepts: string[]
}

export interface SearchHit {
  kind: 'highlight' | 'note' | 'term' | 'phrase'
  ref_id: string
  paper_id: string
  paper_title: string
  text: string
  section_idx: number | null
  page: number | null
}

export interface ReferenceSummary {
  n: number
  text: string
  title: string | null
  abstract: string | null
  note: string | null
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
