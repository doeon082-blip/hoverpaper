/** 리더(핵심 화면): 목차 · 본문 또는 원본 PDF · 이 섹션의 용어. */

import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { toast } from 'sonner'

import { ExplainPractice } from '@/components/reader/ExplainPractice'
import { ImportMarks } from '@/components/reader/ImportMarks'
import { Legend } from '@/components/reader/Legend'
import { MyMarks } from '@/components/reader/MyMarks'
import { Onboarding } from '@/components/reader/Onboarding'
import { ReaderToolbar } from '@/components/reader/ReaderToolbar'
import { ReferenceDialog } from '@/components/reader/ReferenceDialog'
import { SectionView } from '@/components/reader/SectionView'
import { SelectionBar } from '@/components/reader/SelectionBar'
import { SpeakButton } from '@/components/SpeakButton'
import { ComprehensionCheck, ReadinessBox, RecallNotes } from '@/components/reader/StudyAids'
import { TermCard, type TermActions } from '@/components/reader/TermCard'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Drawer, DrawerContent, DrawerDescription, DrawerTitle } from '@/components/ui/drawer'
import { Progress } from '@/components/ui/progress'
import { Sheet, SheetContent, SheetDescription, SheetTitle } from '@/components/ui/sheet'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Textarea } from '@/components/ui/textarea'
import { Toggle } from '@/components/ui/toggle'
import { Translation } from '@/components/Translation'
import { WholePaper } from '@/components/reader/WholePaper'
import { useAnalysis, type AnalysisState } from '@/hooks/useAnalysis'
import { usePaper } from '@/hooks/usePaper'
import { useReadingPlace } from '@/hooks/useReadingPlace'
import { useShortcuts } from '@/hooks/useShortcuts'
import { useTermStates } from '@/hooks/useTermStates'
import { useUndoStack } from '@/hooks/useUndoStack'
import { api } from '@/lib/api'
import { stateKey } from '@/lib/highlight'
import { isLocalId } from '@/lib/id'
import { STATE_LABEL, type HighlightColor } from '@/lib/labels'
import { listMarks, plainPart, type Mark } from '@/lib/reader/marks'
import { errorMessage } from '@/lib/messages'
import { canUsePhoneModel, DEMO, isTouchFirst } from '@/lib/platform'
import { updateSettings, useSettings } from '@/lib/settings'
import { speakable, stopSpeaking } from '@/lib/speak'
import { head } from '@/lib/text'
import { marksAt, marksIn, planHighlight, type TextMark } from '@/lib/reader/textMarks'
import { findTextRange, fold, paintRanges } from '@/lib/reader/textRange'
import type { Annotation, KnowState, NoteGeometry, Paper, Rect, SyncRow, Term } from '@/lib/types'
import { useLive } from '@/lib/useLive'
import { planPdfHighlight } from '@/pdf/marks'
import type { PdfActions, PdfTarget } from '@/pdf/PdfView'
import type { Tool } from '@/pdf/tools'
import { termsFromWords } from '@/pdf/words'
import { db } from '@/sync/db'
import { liveRows, undo, write, type Change } from '@/sync/outbox'
import { useSyncStatus } from '@/sync/status'

const PdfView = lazy(() => import('@/pdf/PdfView'))

interface NoteDraft {
  page: number
  x: number
  y: number
  text: string
  row?: Annotation
}

function Toc({
  paper,
  current,
  read,
  onPick,
}: {
  paper: Paper
  current: number
  read: ReadonlySet<number>
  onPick: (idx: number) => void
}) {
  return (
    <nav aria-label="목차">
      <ol className="space-y-0.5">
        {paper.sections.map((section) => (
          <li key={section.idx}>
            <button
              type="button"
              aria-current={section.idx === current ? 'true' : undefined}
              className={`min-h-11 w-full rounded-md px-2 py-1 text-left text-sm hover:bg-muted ${
                section.idx === current ? 'bg-muted font-semibold' : ''
              }`}
              onClick={() => onPick(section.idx)}
            >
              {section.heading || `섹션 ${section.idx + 1}`}
              {read.has(section.idx) && <span className="text-muted-foreground"> · 읽음</span>}
            </button>
          </li>
        ))}
      </ol>
    </nav>
  )
}

function AnalyzeControls({ state }: { state: AnalysisState }) {
  if (state.status === 'running') {
    return (
      <Button variant="outline" onClick={state.cancel}>
        분석 취소
      </Button>
    )
  }
  if (state.status === 'error') {
    return (
      <div role="alert" className="space-y-1">
        <p className="text-sm text-destructive">{state.error}</p>
        <Button onClick={() => void state.run()}>다시 시도</Button>
      </div>
    )
  }
  if (state.status === 'queued') return <p role="status">맥 연결 안 됨 · 분석 대기 중</p>
  if (state.status === 'done') {
    return (
      <Button variant="outline" onClick={() => void state.run(true)}>
        다시 분석
      </Button>
    )
  }
  return <Button onClick={() => void state.run()}>이 섹션 분석</Button>
}

function TermList({
  terms,
  states,
  onPick,
}: {
  terms: Term[]
  states: ReadonlyMap<string, KnowState>
  onPick: (term: Term) => void
}) {
  if (terms.length === 0) return null
  return (
    <div className="space-y-2">
      <h3 className="font-semibold">이 섹션의 낱말 {terms.length}개</h3>
      <ul aria-label="이 섹션의 용어" className="divide-y">
      {terms.map((term) => {
        const state = states.get(stateKey(term))
        return (
          <li key={`${term.term}-${term.kind}`}>
            <button
              type="button"
              className="w-full rounded-md px-2 py-2 text-left hover:bg-muted"
              onClick={() => onPick(term)}
            >
              <span className="flex items-center justify-between gap-2">
                <span className={state === 'known' ? 'text-muted-foreground' : 'font-medium'}>
                  {term.term}
                </span>
                {state && <Badge variant="secondary">{STATE_LABEL[state]}</Badge>}
              </span>
              <span className="line-clamp-2 text-sm text-muted-foreground">{term.short_def}</span>
            </button>
          </li>
        )
      })}
      </ul>
    </div>
  )
}

function Reader({ paper }: { paper: Paper }) {
  const settings = useSettings()
  const [touch] = useState(isTouchFirst)
  const { idx, ready, go } = useReadingPlace(paper.id, paper.sections.length)
  const section = paper.sections[idx]
  useEffect(() => stopSpeaking, [idx]) // 다른 섹션으로 가면 읽기를 멈춘다.
  const announce = useCallback(
    (at: number) => {
      const heading = paper.sections[at]?.heading || `섹션 ${at + 1}`
      toast(`'${heading}' 분석이 끝났어요`, { action: { label: '보기', onClick: () => go(at) } })
    },
    [paper.sections, go],
  )
  const state = useAnalysis(paper.id, idx, settings.level, section?.analyzed ?? false, announce)
  const { states, cleared, hidden, setState, clearState } = useTermStates()
  const history = useUndoStack()
  // 맥에 못 올린 PDF는 본문이 없으니 원본부터.
  const [view, setView] = useState<'text' | 'pdf'>(isLocalId(paper.id) ? 'pdf' : 'text')
  const [tool, setTool] = useState<Tool>('read')
  const [color, setColor] = useState<HighlightColor>('yellow')
  const [selected, setSelected] = useState<Term | null>(null)
  const [fromPhone, setFromPhone] = useState(false)
  const [sheet, setSheet] = useState<'card' | 'toc' | 'terms' | null>(null)
  const [note, setNote] = useState<NoteDraft | null>(null)
  const [find, setFind] = useState<PdfTarget | null>(null)
  const [spot, setSpot] = useState<{
    quote: string
    section: number
    at: number
    start?: number
  } | null>(null)
  const jumped = useRef(0)
  const article = useRef<HTMLElement>(null)
  const [reference, setReference] = useState<number | null>(null)
  const [params, setParams] = useSearchParams()

  const annotationRows = useLive(
    () => liveRows('annotations', paper.id),
    [paper.id],
    [] as SyncRow[],
  )
  const annotations = annotationRows as Annotation[]
  const progress = useLive(
    () => liveRows('reading_progress', paper.id),
    [paper.id],
    [] as SyncRow[],
  )
  const read = useMemo(() => new Set(progress.map((r) => Number(r.section_idx))), [progress])
  // 원본 PDF에서는 지금까지 분석한 모든 섹션의 용어에 밑줄을 긋는다.
  const allTerms = useLive(
    async () => {
      const found = await db.analyses.where('key').startsWith(`${paper.id}:`).toArray()
      return found.flatMap((f) => f.analysis.terms)
    },
    [paper.id],
    [] as Term[],
  )

  const { prefetch, status } = state
  useEffect(() => {
    const next = paper.sections[idx + 1]
    if (settings.prefetch && status === 'done' && next && !next.analyzed) void prefetch(idx + 1)
  }, [settings.prefetch, status, idx, paper.sections, prefetch])

  const shownKind = useCallback(
    (term: Term) => settings.highlight === 'both' || settings.highlight === term.kind,
    [settings.highlight],
  )
  const analysis = state.analysis
  const sectionTerms = useMemo(() => analysis?.terms ?? [], [analysis])
  const textTerms = useMemo(() => sectionTerms.filter(shownKind), [sectionTerms, shownKind])
  const pdfTerms = useMemo(() => allTerms.filter(shownKind), [allTerms, shownKind])

  const highlights = useMemo<TextMark[]>(
    () =>
      annotations
        .filter((a) => {
          const where = a.geometry as { view?: string; section?: number }
          return a.kind === 'highlight' && where.view === 'text' && where.section === idx
        })
        .map((a) => ({
          id: a.id,
          color: a.color ?? 'yellow',
          quote: a.quote ?? '',
          start: (a.geometry as { start?: number }).start,
        })),
    [annotations, idx],
  )

  /** 본문의 그 문장으로 가서 잠깐 칠해 보여 준다. */
  const showQuote = useCallback(
    (at: number, quote: string, start?: number) => {
      setSheet(null)
      setView('text')
      if (at !== idx) go(at)
      setSpot({ quote, section: at, at: Date.now(), start })
    },
    [idx, go],
  )

  useEffect(() => {
    if (!spot || view !== 'text' || spot.section !== idx || jumped.current === spot.at) return
    let clear = () => {}
    let fade: ReturnType<typeof setTimeout> | undefined
    // 터치에서는 아래 시트가 닫히며 스크롤을 되돌리므로 그 뒤에 움직인다.
    const wait = setTimeout(
      () => {
        jumped.current = spot.at
        const root = article.current
        if (!root) return
        const range =
          findTextRange(root, spot.quote, spot.start) ??
          findTextRange(root, plainPart(spot.quote))
        if (!range) {
          toast('그 문장을 본문에서 못 찾았어요. 원본 PDF에서 확인해 주세요.')
          return
        }
        range.startContainer.parentElement?.scrollIntoView?.({ block: 'center' })
        clear = paintRanges('hp-find', [range])
        fade = setTimeout(() => clear(), 3000)
      },
      touch ? 350 : 0,
    )
    return () => {
      clearTimeout(wait)
      clearTimeout(fade)
      clear()
    }
  }, [spot, view, idx, touch])

  const marks = useMemo(() => listMarks(annotations, paper.sections), [annotations, paper.sections])

  const openMark = (mark: Mark) => {
    if (mark.at.view === 'text') {
      showQuote(mark.at.section, mark.text, mark.at.start)
      return
    }
    setSheet(null)
    setView('pdf')
    setFind({ page: mark.at.page, top: mark.at.top, at: Date.now() })
  }

  // 검색·복습에서 "그 자리로" 온 주소(?mark= · ?section= · ?q=). 한 번 옮기고 주소에서 지운다.
  useEffect(() => {
    if (!ready) return
    const markId = params.get('mark')
    const query = params.get('q')
    const at = params.get('section')
    if (markId === null && query === null && at === null) return
    const move = () => {
      if (markId !== null) {
        const mark = marks.find((m) => m.row.id === markId)
        if (!mark) return // 표시를 아직 못 읽었으면 다음에.
        openMark(mark)
      } else {
        const holds = (text: string) => fold(text).includes(fold(query ?? ''))
        const found = query ? paper.sections.findIndex((s) => holds(s.markdown)) : -1
        const target = at !== null ? Number(at) : found < 0 ? idx : found
        if (query) showQuote(target, query)
        else go(target)
      }
      setParams({}, { replace: true })
    }
    const timer = setTimeout(move, 0)
    return () => clearTimeout(timer)
  })

  const remove = async (rows: Annotation[]): Promise<Change[]> => {
    const changes: Change[] = []
    for (const row of rows) changes.push(await write('annotations', row, { deleted: true }))
    return changes.filter((change) => change.after) // 이미 지운 것은 뺀다
  }

  const eraseRows = async (rows: Annotation[]) => {
    const changes = await remove(rows)
    if (changes.length === 0) return
    history.push(changes)
    toast('지웠어요', {
      duration: 5000,
      action: { label: '되돌리기', onClick: () => void Promise.all(changes.map((c) => undo(c))) },
    })
  }
  const erase = (...rows: Annotation[]) => void eraseRows(rows)

  const actions = useMemo<TermActions>(
    () => ({
      onState: (term, value) => {
        const change = states.get(stateKey(term)) === value ? clearState : setState
        void change(stateKey(term), term.kind, value, term.term)
        setSheet(null)
      },
      onReport: (term) =>
        api.report({ paper_id: paper.id, idx, term: term.term, level: settings.level }).then(
          () => {
            toast("신고했어요. '다시 분석'을 누르면 새 설명을 받아요.")
            return true
          },
          (error: unknown) => {
            toast(errorMessage(error))
            return false
          },
        ),
      onShowSource: paper.has_file
        ? (label) => {
            setView('pdf')
            setSheet(null)
            setFind({ label, at: Date.now() })
          }
        : undefined,
      onShowEvidence: (quote) => {
        const flat = (text: string) => fold(text).replace(/\s+/g, ' ')
        const wanted = flat(plainPart(quote))
        const here = flat(section?.markdown ?? '').includes(wanted)
        const other = paper.sections.findIndex((s) => flat(s.markdown).includes(wanted))
        showQuote(here || other < 0 ? idx : other, quote)
      },
    }),
    [
      states,
      setState,
      clearState,
      paper.id,
      paper.has_file,
      paper.sections,
      section,
      idx,
      settings.level,
      showQuote,
    ],
  )

  const select = useCallback(
    (term: Term, phone = false) => {
      setSelected(term)
      setFromPhone(phone)
      if (touch) setSheet('card')
    },
    [touch],
  )

  const offline = useSyncStatus().state === 'offline'
  const definable = offline && canUsePhoneModel() && settings.phoneModel && settings.phonePath !== ''

  const define = async (word: string, paragraph: string) => {
    window.getSelection()?.removeAllRanges()
    const busy = toast.loading(`'${word}' 뜻을 찾는 중…`)
    try {
      const { defineWord } = await import('@/lib/phone/define')
      const found = await defineWord({
        paperId: paper.id,
        idx,
        level: settings.level,
        word,
        paragraph,
        terms: [...sectionTerms, ...allTerms],
        analyzed: Boolean(analysis),
      })
      if ('term' in found) select(found.term, found.phone)
      else toast(`${found.reason} 맥에 연결되면 이 섹션을 분석해요.`)
    } catch (error) {
      toast(errorMessage(error))
    } finally {
      toast.dismiss(busy)
    }
  }

  const add = async (values: Record<string, unknown>): Promise<Change> =>
    write('annotations', { paper_id: paper.id, source: 'app', ...values })

  const prose = useCallback(
    () => article.current?.querySelector<HTMLElement>('[data-prose]') ?? null,
    [],
  )
  const textMarks = useMemo(
    () => ({
      inRange: (range: Range) => {
        const root = prose()
        return root ? marksIn(root, highlights, range) : []
      },
      atPoint: (x: number, y: number) => {
        const root = prose()
        return root ? marksAt(root, highlights, x, y) : null
      },
    }),
    [highlights, prose],
  )
  const rowsOf = (ids: string[]) => annotations.filter((a) => ids.includes(a.id))

  const markSelection = async (picked: HighlightColor = color) => {
    setColor(picked)
    const selection = window.getSelection()
    const root = prose()
    const plan =
      root && selection && selection.rangeCount > 0 && !selection.isCollapsed
        ? planHighlight(root, highlights, selection.getRangeAt(0), picked)
        : ({ kind: 'outside' } as const)
    if (plan.kind === 'outside') {
      toast('본문에서 칠할 글을 먼저 골라 주세요.')
      return
    }
    selection?.removeAllRanges()
    if (plan.kind === 'same') {
      toast("이미 칠한 곳이에요. 누르면 '지우기'가 나와요.")
      return
    }
    // 겹치던 것은 지우고 하나로. '취소' 한 번에 함께 돌아온다.
    const removed = await remove(rowsOf(plan.remove))
    const added = await add({
      page: idx,
      kind: 'highlight',
      color: picked,
      quote: plan.quote,
      geometry: { view: 'text', section: idx, start: plan.start },
    })
    history.push([...removed, added])
  }

  const recolor = async (ids: string[], picked: HighlightColor) => {
    setColor(picked)
    const changes: Change[] = []
    for (const row of rowsOf(ids)) {
      if (row.color !== picked) changes.push(await write('annotations', { ...row, color: picked }))
    }
    history.push(changes)
  }

  const pdfActions: PdfActions = {
    onStroke: (page, points, words) => {
      void (async () => {
        const changes = [
          await add({ page, kind: 'ink', color, quote: words.join(' ') || null, geometry: points }),
        ]
        // 펜 밑줄 = 학습 기록. 버튼으로 고른 상태는 outbox의 규칙이 지켜 준다.
        const marked: Change[] = []
        for (const found of termsFromWords(words, allTerms)) {
          if (states.get(found.term) === 'fuzzy') continue // 이미 담긴 낱말
          const change = await write('user_term_states', {
            ...found,
            state: 'fuzzy',
            source: 'pen',
          })
          if (change.after) marked.push(change)
        }
        history.push([...changes, ...marked])
        if (marked.length > 0) {
          toast(`${marked.length}개를 '헷갈려'에 담았어요`, {
            duration: 5000,
            action: {
              label: '되돌리기',
              onClick: () => void Promise.all(marked.map((c) => undo(c))),
            },
          })
        }
      })()
    },
    onHighlight: (page, quote, geometry) => {
      void (async () => {
        const here = annotations.filter((a) => a.page === page && Array.isArray(a.geometry))
        const plan = planPdfHighlight(here, quote, geometry as Rect[], color)
        if (plan.kind === 'same') {
          toast("이미 칠한 곳이에요. 누르면 '지우기'가 나와요.")
          return
        }
        const removed = await remove(plan.remove)
        const added = await add({
          page,
          kind: 'highlight',
          color,
          quote: plan.quote,
          geometry: plan.rects,
        })
        history.push([...removed, added])
      })()
    },
    onNote: (page, x, y) => setNote({ page, x, y, text: '' }),
    onOpenNote: (row) => {
      const at = row.geometry as NoteGeometry
      setNote({ page: row.page, x: at.x, y: at.y, text: at.text, row })
    },
    onErase: erase,
    onSpot: (term) => {
      setSelected(term)
      setFromPhone(false)
      setSheet('card')
    },
  }

  const saving = useRef<NoteDraft | null>(null)
  const saveNote = async (remove = false) => {
    // 저장이 끝나기 전에 또 누르면 같은 메모가 두 개 겹쳐 생긴다.
    if (!note || saving.current === note) return
    saving.current = note
    const geometry = { x: note.x, y: note.y, text: head(note.text, 2000) }
    const change = note.row
      ? await write('annotations', { ...note.row, geometry }, { deleted: remove })
      : await add({ page: note.page, kind: 'note', geometry })
    history.push([change])
    setNote(null)
    if (remove) {
      toast('메모를 지웠어요', {
        duration: 5000,
        action: { label: '되돌리기', onClick: () => void undo(change) },
      })
    }
  }

  const mark = (value: KnowState) =>
    selected ? () => void setState(stateKey(selected), selected.kind, value, selected.term) : undefined

  /** 원본 PDF를 그 섹션 제목이 있는 곳으로 옮긴다. 쪽으로 나눈 서류('6–10쪽')는 첫 쪽으로. */
  const showInPdf = (at: number) => {
    const heading = paper.sections[at]?.heading
    if (!heading) return
    const first = /^(\d+)–\d+쪽$/.exec(heading)?.[1]
    setFind(first ? { page: Number(first) - 1, at: Date.now() } : { label: heading, at: Date.now() })
  }
  /** 섹션 바꾸기. 원본 PDF를 보는 중이면 그 자리로도 옮긴다. */
  const turn = (next: number) => {
    go(next)
    if (view === 'pdf') showInPdf(next)
  }

  useShortcuts({
    next: () => turn(idx + 1),
    previous: () => turn(idx - 1),
    known: mark('known'),
    fuzzy: mark('fuzzy'),
    unknown: mark('unknown'),
    highlight: () => (view === 'pdf' ? setTool('highlight') : void markSelection()),
    pen: paper.has_file
      ? () => {
          setView('pdf')
          setTool('pen')
        }
      : undefined,
    undo: () => void history.undo(),
    redo: () => void history.redo(),
  })

  if (!ready || !section) return <p role="status" className="p-4">불러오는 중…</p>

  const percent = Math.round((read.size / paper.sections.length) * 100)
  const pick = (next: number) => {
    turn(next)
    setSheet(null)
    setSelected(null)
  }

  return (
    <div>
      <Progress value={percent} aria-label={`논문 진도 ${percent}%`} className="h-1 rounded-none" />
      {/* 인쇄할 때 flex면 본문이 통째로 둘째 쪽으로 밀려 첫 쪽이 백지가 된다. */}
      <div className="mx-auto flex max-w-7xl gap-6 p-4 pb-24 lg:pb-4 print:block print:pb-0">
        <aside className="sticky top-4 hidden max-h-[90vh] w-60 shrink-0 overflow-y-auto lg:block">
          <Toc paper={paper} current={idx} read={read} onPick={pick} />
        </aside>
        <main className="min-w-0 flex-1">
          <Link to="/" className="hp-screen text-sm text-primary underline">
            ← 라이브러리
          </Link>
          <h2 className="my-1 text-xl font-semibold">{paper.title}</h2>
          {paper.authors.length > 0 && (
            <p className="mb-2 text-sm text-muted-foreground">{paper.authors.join(', ')}</p>
          )}
          {!isLocalId(paper.id) &&
            (paper.source_kind === 'arxiv' || paper.references.length > 0) && (
              <ReadinessBox paperId={paper.id} />
            )}
          <WholePaper
            key={paper.id}
            paper={paper}
            canAnalyze={!DEMO && !isLocalId(paper.id)}
            analyze={state.ensure}
          />
          <Tabs
          value={view}
          onValueChange={(value) => {
            setView(value as 'text' | 'pdf')
            if (value === 'pdf') showInPdf(idx)
          }}
        >
            <div
              className={`mb-3 flex flex-wrap items-center gap-2 ${view === 'pdf' ? 'sticky top-0 z-20 bg-background py-2' : ''}`}
            >
              {paper.has_file && (
                <TabsList>
                  <TabsTrigger value="text">본문</TabsTrigger>
                  <TabsTrigger value="pdf">원본 PDF</TabsTrigger>
                </TabsList>
              )}
              <ReaderToolbar
                pdf={view === 'pdf'}
                tool={tool}
                onTool={setTool}
                color={color}
                onColor={setColor}
                onUndo={() => void history.undo()}
                onRedo={() => void history.redo()}
                canUndo={history.canUndo}
                canRedo={history.canRedo}
              />
            </div>
            <Onboarding />
            <TabsContent value="pdf">
              <Suspense fallback={<p role="status">PDF 보기를 불러오는 중…</p>}>
                <PdfView
                  paperId={paper.id}
                  tool={tool}
                  color={color}
                  annotations={annotations.filter((a) => Array.isArray(a.geometry) || a.kind === 'note')}
                  terms={pdfTerms}
                  hidden={hidden}
                  states={states}
                  actions={pdfActions}
                  find={find}
                />
              </Suspense>
            </TabsContent>
            <TabsContent value="text">
              <article ref={article} className="mx-auto max-w-(--reader-width,72ch)">
                <SelectionBar
                  root={article}
                  touch={touch}
                  onPick={(c) => void markSelection(c)}
                  marks={textMarks}
                  onRecolor={(ids, c) => void recolor(ids, c)}
                  onErase={(ids) => void eraseRows(rowsOf(ids))}
                  onDefine={definable ? (word, paragraph) => void define(word, paragraph) : undefined}
                />
                {analysis?.question && (
                  <details className="hp-screen mb-3 rounded-lg border p-3 text-sm">
                    <summary className="cursor-pointer">읽기 전 질문 (건너뛰어도 돼요)</summary>
                    <p className="mt-2">{analysis.question}</p>
                  </details>
                )}
                <div className="mb-2 flex flex-wrap items-center gap-2">
                  <h3 className="font-serif text-2xl font-semibold">
                    {section.heading || `섹션 ${idx + 1}`}
                  </h3>
                  {analysis?.provider === 'phone' && <Badge variant="outline">폰 모델</Badge>}
                  <SpeakButton
                    text={speakable(section.markdown)}
                    label="이 섹션 듣기"
                    caption="듣기"
                  />
                </div>
                <div className="mb-3 lg:hidden">
                  <AnalyzeStatus state={state} />
                </div>
                {sectionTerms.length > 0 && (
                  <div className="mb-3">
                    <Legend />
                  </div>
                )}
                <RecallNotes notes={analysis?.recall ?? []} states={states} cleared={cleared} />
                <div className="mb-3">
                  <Translation key={`${paper.id}-${idx}`} text={speakable(section.markdown)} />
                </div>
                <SectionView
                  references={paper.references.length}
                  onReference={setReference}
                  markdown={section.markdown}
                  terms={textTerms}
                  hidden={hidden}
                  states={states}
                  highlights={highlights}
                  actions={actions}
                  touch={touch}
                  analyzing={state.status === 'running'}
                  allUnderlines={settings.allUnderlines}
                  onSelect={select}
                />
                {analysis?.question && (
                  <ComprehensionCheck
                    key={`${paper.id}:${idx}`}
                    id={`q:${paper.id}:${idx}`}
                    question={analysis.question}
                  />
                )}
                {analysis && !DEMO && !isLocalId(paper.id) && (
                  <ExplainPractice
                    key={`explain:${paper.id}:${idx}`}
                    paperId={paper.id}
                    idx={idx}
                    onShowEvidence={(quote) => showQuote(idx, quote)}
                  />
                )}
                <div className="mt-6 hidden justify-between lg:flex">
                  <Button variant="outline" disabled={idx === 0} onClick={() => pick(idx - 1)}>
                    ← 이전 섹션
                  </Button>
                  <Button
                    variant="outline"
                    disabled={idx === paper.sections.length - 1}
                    onClick={() => pick(idx + 1)}
                  >
                    다음 섹션 →
                  </Button>
                </div>
              </article>
            </TabsContent>
          </Tabs>
        </main>
        <aside className="sticky top-4 hidden max-h-[90vh] w-80 shrink-0 space-y-3 overflow-y-auto lg:block">
          <div className="flex flex-wrap items-start gap-2">
            <AnalyzeControls state={state} />
            {state.status === 'done' && (
              <Toggle
                variant="outline"
                pressed={settings.prefetch}
                onPressedChange={(prefetch) => updateSettings({ prefetch })}
              >
                다음 섹션 미리 분석
              </Toggle>
            )}
          </div>
          {state.status === 'none' && (
            <p className="text-sm text-muted-foreground">
              누르면 이 섹션의 어려운 말에 밑줄을 긋고 쉬운 뜻을 달아 줘요. 기다리는 동안에도 읽을 수
              있어요.
            </p>
          )}
          <TermList terms={sectionTerms} states={states} onPick={select} />
          <MyMarks
            title={paper.title}
            marks={marks}
            onOpen={openMark}
            onRemove={(mark) => erase(mark.row)}
          />
          {!DEMO && !isLocalId(paper.id) && <ImportMarks paperId={paper.id} />}
          {selected && !touch && (
            <div className="rounded-xl border p-3">
              <TermCard
                term={selected}
                state={states.get(stateKey(selected))}
                actions={actions}
                phone={fromPhone}
              />
            </div>
          )}
        </aside>
      </div>

      {/* 좁은 화면: 아래 고정 바 */}
      <div className="hp-screen fixed inset-x-0 bottom-0 z-30 flex items-center justify-between gap-1 border-t bg-background p-2 lg:hidden">
        <Button variant="ghost" className="h-11" disabled={idx === 0} onClick={() => pick(idx - 1)}>
          이전
        </Button>
        <Button variant="ghost" className="h-11" onClick={() => setSheet('toc')}>
          목차
        </Button>
        <Button
          className="h-11"
          disabled={state.status === 'running' || state.status === 'queued'}
          onClick={() => void state.run(state.status === 'done')}
        >
          분석
        </Button>
        <Button variant="ghost" className="h-11" onClick={() => setSheet('terms')}>
          용어
        </Button>
        <Button
          variant="ghost"
          className="h-11"
          disabled={idx === paper.sections.length - 1}
          onClick={() => pick(idx + 1)}
        >
          다음
        </Button>
      </div>

      <Sheet open={sheet === 'toc'} onOpenChange={(open) => setSheet(open ? 'toc' : null)}>
        <SheetContent side="top" className="max-h-[70vh] overflow-y-auto p-4">
          <SheetTitle>목차</SheetTitle>
          <SheetDescription>읽을 섹션을 골라요.</SheetDescription>
          <Toc paper={paper} current={idx} read={read} onPick={pick} />
        </SheetContent>
      </Sheet>
      <Drawer
        open={sheet === 'terms' || (sheet === 'card' && selected !== null)}
        onOpenChange={(open) => !open && setSheet(null)}
      >
        <DrawerContent>
          <div className="max-h-[50vh] overflow-y-auto p-4">
            <DrawerTitle className="sr-only">
              {sheet === 'card' ? '용어 설명' : '이 섹션의 용어'}
            </DrawerTitle>
            <DrawerDescription className="sr-only">눌러서 상태를 고를 수 있어요.</DrawerDescription>
            {sheet === 'card' && selected ? (
              <TermCard
                term={selected}
                state={states.get(stateKey(selected))}
                actions={actions}
                phone={fromPhone}
              />
            ) : (
              <div className="space-y-3">
                {sectionTerms.length > 0 ? (
                  <TermList
                    terms={sectionTerms}
                    states={states}
                    onPick={(term) => {
                      setSelected(term)
                      setSheet('card')
                    }}
                  />
                ) : (
                  <div className="space-y-2">
                    <p>아직 분석한 용어가 없어요.</p>
                    <AnalyzeControls state={state} />
                  </div>
                )}
                <MyMarks
                  title={paper.title}
                  marks={marks}
                  onOpen={openMark}
                  onRemove={(mark) => erase(mark.row)}
                />
                {!DEMO && !isLocalId(paper.id) && <ImportMarks paperId={paper.id} />}
              </div>
            )}
          </div>
        </DrawerContent>
      </Drawer>
      {reference !== null && (
        <ReferenceDialog
          paperId={paper.id}
          n={reference}
          text={paper.references[reference - 1] ?? ''}
          onClose={() => setReference(null)}
        />
      )}
      <Sheet open={note !== null} onOpenChange={(open) => !open && setNote(null)}>
        <SheetContent side="bottom" className="space-y-2 p-4">
          <SheetTitle>메모</SheetTitle>
          <SheetDescription>이 자리에 남길 말을 적어요.</SheetDescription>
          <Textarea
            aria-label="메모 내용"
            autoFocus
            maxLength={2000}
            value={note?.text ?? ''}
            onChange={(event) => setNote((n) => (n ? { ...n, text: event.target.value } : n))}
          />
          <div className="flex gap-2">
            <Button disabled={!note?.text.trim()} onClick={() => void saveNote()}>
              저장
            </Button>
            {note?.row && (
              <Button variant="destructive" onClick={() => void saveNote(true)}>
                삭제
              </Button>
            )}
          </div>
        </SheetContent>
      </Sheet>
    </div>
  )
}

/** 좁은 화면에서는 분석 버튼이 아래 바에 있고, 여기에는 상태만 보여 준다. */
function AnalyzeStatus({ state }: { state: AnalysisState }) {
  if (state.status === 'error' || state.status === 'queued') return <AnalyzeControls state={state} />
  if (state.status === 'running') return <AnalyzeControls state={state} />
  return null
}

export default function ReaderPage() {
  const { id = '' } = useParams()
  const paper = usePaper(id)
  if (paper.isPending) {
    return (
      <p role="status" className="p-4">
        불러오는 중…
      </p>
    )
  }
  if (paper.isError) {
    return (
      <div role="alert" className="space-y-2 p-4">
        <p>{errorMessage(paper.error)}</p>
        <Button variant="outline" onClick={() => void paper.refetch()}>
          다시 시도
        </Button>
        <Button asChild variant="ghost">
          <Link to="/">라이브러리로</Link>
        </Button>
      </div>
    )
  }
  return <Reader key={paper.data.id} paper={paper.data} />
}
