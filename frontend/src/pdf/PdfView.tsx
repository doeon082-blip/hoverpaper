/** 원본 PDF: pdf.js 화면 + 글자 층 + 형광펜·용어 밑줄 + 펜. 보이는 쪽만 그린다. */

// 호환(legacy) 빌드: 최신 빌드는 조금 지난 안드로이드 WebView·아이패드에 없는 기능(Map.getOrInsertComputed
// 등)을 써서 원본 PDF가 열리지 않았다. 호환 빌드는 없는 기능만 채워 넣는다.
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs'
import type { PDFDocumentProxy } from 'pdfjs-dist'
import workerUrl from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?url'
import { useEffect, useMemo, useRef, useState } from 'react'

import { Button } from '@/components/ui/button'
import { api } from '@/lib/api'
import { isTouchFirst } from '@/lib/platform'
import { pdfAssets } from '@/lib/pdfAssets'
import { useSettings } from '@/lib/settings'
import { compileTerms, type Matcher } from '@/lib/highlight'
import type { HighlightColor } from '@/lib/labels'
import { errorMessage } from '@/lib/messages'
import type { Annotation, KnowState, Rect, StrokePoint, Term } from '@/lib/types'
import { db } from '@/sync/db'

import { hitsRect, toPagePoint } from './coords'
import { HighlightLayer, type TermSpot } from './HighlightLayer'
import { InkLayer } from './InkLayer'
import { selectionIn, termSpots, wordsUnder } from './textLayer'
import type { Tool } from './tools'

pdfjs.GlobalWorkerOptions.workerSrc = workerUrl

export interface PdfActions {
  onStroke: (page: number, points: StrokePoint[], words: string[]) => void
  onHighlight: (page: number, quote: string, rects: number[][]) => void
  onNote: (page: number, x: number, y: number) => void
  onOpenNote: (annotation: Annotation) => void
  onErase: (...annotations: Annotation[]) => void
  onSpot: (term: Term) => void
}

interface Props {
  paperId: string
  tool: Tool
  color: HighlightColor
  annotations: Annotation[]
  terms: Term[]
  hidden: ReadonlySet<string>
  states: ReadonlyMap<string, KnowState>
  actions: PdfActions
  /** 찾아갈 곳. 바뀔 때마다 그 쪽으로 이동. */
  find?: PdfTarget | null
}

/** '그림 2'·섹션 제목 같은 글을 찾거나, 쪽과 높이(비율)를 바로 가리킨다. */
export interface PdfTarget {
  label?: string
  page?: number
  top?: number
  at: number
}

async function loadFile(paperId: string): Promise<ArrayBuffer> {
  const cached = await db.files.get(paperId)
  if (cached) return cached.data
  const data = await api.paperFile(paperId)
  await db.files.put({ id: paperId, data })
  return data
}

function PdfPage({
  document: pdf,
  number,
  width,
  ratio,
  matchers,
  repeats,
  picked,
  onPick,
  ...props
}: Omit<Props, 'paperId' | 'terms' | 'hidden' | 'find'> & {
  document: PDFDocumentProxy
  number: number
  width: number
  /** 첫 쪽의 높이/너비. 아직 안 그린 쪽의 자리를 잡는 데 쓴다. */
  ratio: number
  matchers: Matcher[]
  repeats: 'all' | 'faint' | 'none'
  /** 눌러서 고른 형광펜. '지우기' 버튼을 그 위에 띄운다. */
  picked: string[]
  onPick: (ids: string[]) => void
}) {
  const host = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const layer = useRef<HTMLDivElement>(null)
  const [visible, setVisible] = useState(number <= 2)
  const [size, setSize] = useState({ width, height: width * ratio })
  const [spots, setSpots] = useState<TermSpot[]>([])
  const [rendered, setRendered] = useState(0)
  const page = number - 1
  const mine = props.annotations.filter((a) => a.page === page)

  useEffect(() => {
    if (visible || !host.current || typeof IntersectionObserver === 'undefined') return
    const observer = new IntersectionObserver(
      (entries) => entries.some((e) => e.isIntersecting) && setVisible(true),
      { rootMargin: '600px' },
    )
    observer.observe(host.current)
    return () => observer.disconnect()
  }, [visible])

  useEffect(() => {
    if (!visible) return
    let cancelled = false
    let task: { cancel: () => void } | undefined
    void (async () => {
      const source = await pdf.getPage(number)
      if (cancelled || !canvas.current || !layer.current) return
      const scale = width / source.getViewport({ scale: 1 }).width
      const viewport = source.getViewport({ scale })
      setSize({ width: viewport.width, height: viewport.height })
      const ratio = window.devicePixelRatio || 1
      canvas.current.width = Math.floor(viewport.width * ratio)
      canvas.current.height = Math.floor(viewport.height * ratio)
      const render = source.render({
        canvas: canvas.current,
        viewport,
        transform: ratio === 1 ? undefined : [ratio, 0, 0, ratio, 0, 0],
      })
      task = render
      await render.promise
      layer.current.replaceChildren()
      layer.current.style.setProperty('--total-scale-factor', String(scale))
      // 왜: 문서 언어(ko)를 따라가면 글자 층의 sans-serif가 한글 글꼴이 되어 폭이 어긋난다.
      // 화면의 글자 층과 pdf.js가 폭을 재는 캔버스가 같은 언어를 쓰게 맞춘다.
      const text = await source.getTextContent()
      if (cancelled || !layer.current) return
      const lang = text.lang || 'en'
      layer.current.lang = lang
      await new pdfjs.TextLayer({
        textContentSource: { ...text, lang },
        container: layer.current,
        viewport,
      }).render()
      if (!cancelled) setRendered((n) => n + 1)
    })().catch((error: unknown) => {
      if (!cancelled) console.warn('PDF 쪽 그리기 실패', error)
    })
    return () => {
      cancelled = true
      task?.cancel()
    }
  }, [visible, pdf, number, width])

  useEffect(() => {
    if (!rendered || !host.current || !layer.current) return
    setSpots(termSpots(layer.current, host.current.getBoundingClientRect(), matchers, repeats))
  }, [rendered, matchers, repeats])

  const stroke = (points: StrokePoint[]) => {
    const words =
      layer.current && host.current
        ? wordsUnder(layer.current, host.current.getBoundingClientRect(), points)
        : []
    props.actions.onStroke(page, points, words)
  }

  const marking = props.tool === 'read' || props.tool === 'highlight'
  const targets = marking ? mine.filter((a) => picked.includes(a.id)) : []
  const corner = (targets[0]?.geometry as Rect[] | undefined)?.[0]

  const select = (event: React.PointerEvent) => {
    if (!marking || !host.current) return
    const found = props.tool === 'highlight' ? selectionIn(host.current) : null
    if (found) {
      props.actions.onHighlight(page, found.quote, found.rects)
      window.getSelection()?.removeAllRanges()
      return
    }
    // 끌지 않고 누른 것: 그 자리의 형광펜을 고른다. 밑줄 낱말·메모 버튼은 제 할 일이 있다.
    if (window.getSelection()?.toString().trim()) return
    if ((event.target as Element).closest('button')) return
    const point = toPagePoint(event.clientX, event.clientY, host.current.getBoundingClientRect())
    const hit = mine.filter(
      (a) =>
        a.kind === 'highlight' &&
        Array.isArray(a.geometry) &&
        (a.geometry as Rect[]).some((rect) => hitsRect(point, rect)),
    )
    onPick(hit.map((a) => a.id))
  }

  return (
    <div
      ref={host}
      data-page={number}
      className="relative mx-auto mb-4 bg-white shadow"
      style={{ width: size.width, height: size.height }}
      onPointerUp={select}
    >
      <canvas ref={canvas} style={{ width: size.width, height: size.height }} />
      <div ref={layer} className="textLayer" />
      <HighlightLayer
        through={props.tool === 'highlight'}
        annotations={mine}
        spots={spots}
        states={props.states}
        onSpot={props.actions.onSpot}
        onNote={props.actions.onOpenNote}
      />
      {corner && (
        <button
          type="button"
          data-erase
          className="absolute z-20 min-h-11 -translate-y-full rounded-full border bg-popover px-4 text-sm font-medium shadow-md"
          style={{ left: `${corner[0] * 100}%`, top: `${corner[1] * 100}%` }}
          onClick={() => {
            props.actions.onErase(...targets)
            onPick([])
          }}
        >
          지우기
        </button>
      )}
      <InkLayer
        width={size.width}
        height={size.height}
        tool={props.tool}
        color={props.color}
        annotations={mine}
        onStroke={stroke}
        onErase={props.actions.onErase}
        onNote={(x, y) => props.actions.onNote(page, x, y)}
        onOpenNote={props.actions.onOpenNote}
      />
    </div>
  )
}

export default function PdfView({ paperId, terms, hidden, find, ...props }: Props) {
  const [pdf, setPdf] = useState<PDFDocumentProxy | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [attempt, setAttempt] = useState(0)
  const [picked, setPicked] = useState<string[]>([])
  const [width, setWidth] = useState(0)
  const [ratio, setRatio] = useState(1.414)
  const host = useRef<HTMLDivElement>(null)
  const matchers = useMemo(() => compileTerms(terms, hidden), [terms, hidden])
  const { allUnderlines } = useSettings()
  // 반복 낱말: 마우스는 올리면 보이게, 터치는 잘못 누르지 않게 뺀다.
  const repeats = allUnderlines ? 'all' : isTouchFirst() ? 'none' : 'faint'

  // '지우기' 버튼은 다른 곳을 누르면 닫는다.
  useEffect(() => {
    if (picked.length === 0) return
    const outside = (event: Event) => {
      if (!(event.target as Element).closest?.('[data-erase]')) setPicked([])
    }
    document.addEventListener('pointerdown', outside)
    return () => document.removeEventListener('pointerdown', outside)
  }, [picked])

  useEffect(() => {
    let cancelled = false
    let task: ReturnType<typeof pdfjs.getDocument> | undefined
    void (async () => {
      const data = await loadFile(paperId)
      if (cancelled) return
      task = pdfjs.getDocument({ data: new Uint8Array(data.slice(0)), ...pdfAssets() })
      const loaded = await task.promise
      // 자리를 A4로 잡아 두면 US 규격 논문은 그려지며 줄어, 건너뛰어 간 자리가 밀린다.
      const first = (await loaded.getPage(1)).getViewport({ scale: 1 })
      if (cancelled) return
      setRatio(first.height / first.width)
      setPdf(loaded)
    })().catch((failure: unknown) => {
      if (!cancelled) setError(errorMessage(failure))
    })
    return () => {
      cancelled = true
      void task?.destroy()
    }
  }, [paperId, attempt])

  useEffect(() => {
    const element = host.current
    if (!element) return
    const measure = () => setWidth(Math.min(900, element.clientWidth || 800))
    measure()
    window.addEventListener('resize', measure)
    return () => window.removeEventListener('resize', measure)
  }, [])

  useEffect(() => {
    if (!pdf || !find) return
    let stale = false // 섹션을 빠르게 바꿔 누르면 앞서 찾던 결과는 버린다.
    const show = (number: number, top: number) => {
      const sheet = host.current?.querySelector(`[data-page="${number}"]`)
      if (!sheet) return
      sheet.scrollIntoView?.()
      // 위에 고정된 도구 막대에 가리지 않게 여유를 둔다.
      window.scrollBy?.(0, top * sheet.clientHeight - 140)
    }
    if (find.page !== undefined) {
      show(find.page + 1, find.top ?? 0)
      return
    }
    const label = find.label
    if (!label) return
    void (async () => {
      // 줄이 바뀌며 생긴 빈칸·붙임표와 작은 대문자 글꼴에 상관없이 맞춰 본다.
      const squash = (text: string) => text.replace(/[\s-]+/g, '').toLowerCase()
      const wanted = squash(label)
      let spot: { number: number; top: number } | undefined
      for (let number = 1; number <= pdf.numPages; number++) {
        const page = await pdf.getPage(number)
        const content = await page.getTextContent()
        if (stale) return
        const items = content.items.flatMap((item) => ('str' in item ? [item] : []))
        const starts: number[] = []
        let text = ''
        for (const item of items) {
          starts.push(text.length)
          text += squash(item.str)
        }
        // 줄 첫머리에 있으면 언급이 아니라 그 그림·식·제목 자체일 가능성이 높다.
        const own = starts.findIndex(
          (at, i) => (i === 0 || items[i - 1].hasEOL) && text.startsWith(wanted, at),
        )
        const at = own >= 0 ? starts[own] : text.indexOf(wanted)
        if (at < 0 || (spot && own < 0)) continue
        const y = items[starts.findLastIndex((start) => start <= at)].transform[5] as number
        spot = { number, top: (page.view[3] - y) / (page.view[3] - page.view[1]) }
        if (own >= 0) break
      }
      // 못 찾으면 읽던 자리를 그대로 둔다.
      if (spot) show(spot.number, spot.top)
    })()
    return () => {
      stale = true
    }
  }, [pdf, find])

  return (
    <div ref={host} className="w-full">
      {error && (
        <div role="alert" className="space-y-2">
          <p>{error}</p>
          <Button
            variant="outline"
            onClick={() => {
              setError(null)
              setAttempt((n) => n + 1)
            }}
          >
            다시 시도
          </Button>
        </div>
      )}
      {!pdf && !error && <p role="status">PDF를 여는 중…</p>}
      {pdf &&
        width > 0 &&
        Array.from({ length: pdf.numPages }, (_, i) => (
          <PdfPage
            key={i}
            document={pdf}
            number={i + 1}
            width={width}
            ratio={ratio}
            matchers={matchers}
            repeats={repeats}
            picked={picked}
            onPick={setPicked}
            {...props}
          />
        ))}
    </div>
  )
}
