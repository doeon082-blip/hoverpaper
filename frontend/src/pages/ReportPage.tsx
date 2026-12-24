/** 공부 리포트: 이번 주·이번 달에 읽고 표시한 것을 모아 보고, 메일·복사·인쇄로 내보낸다. */

import { useQuery } from '@tanstack/react-query'
import { Copy, Mail, Printer } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { toast } from 'sonner'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { api } from '@/lib/api'
import { copyText } from '@/lib/clipboard'
import { STATE_LABEL } from '@/lib/labels'
import { loadLibrary } from '@/lib/library'
import { canPrint, openMail } from '@/lib/platform'
import {
  buildReport,
  isMailAddress,
  mailLink,
  reportText,
  reportTitle,
  type Report,
  type ReportRange,
} from '@/lib/report'
import { updateSettings, useSettings } from '@/lib/settings'
import type { Annotation } from '@/lib/types'
import { useLive } from '@/lib/useLive'
import { liveRows } from '@/sync/outbox'

const RANGES: [ReportRange, string][] = [
  [7, '이번 주'],
  [30, '이번 달'],
  ['all', '전체'],
]
/** 화면에는 논문마다 이만큼만. 복사·메일·인쇄에는 모두 담는다. */
const SHOWN_MARKS = 10

function Numbers({ report }: { report: Report }) {
  const rows: [string, string][] = [
    ['읽은 섹션', `${report.sections}개`],
    ['복습한 카드', `${report.cards}장`],
    ['기억한 비율', report.remembered === null ? '–' : `${Math.round(report.remembered * 100)}%`],
    ['연속', `${report.streak}일`],
    ['형광펜·밑줄', `${report.highlights}개`],
    ['메모', `${report.notes}개`],
    ['몰라·헷갈려 표시', `${report.marked.unknown + report.marked.fuzzy}개`],
    ['알아 표시', `${report.marked.known}개`],
  ]
  return (
    <dl aria-label="한눈에" className="grid grid-cols-2 gap-2 sm:grid-cols-4">
      {rows.map(([label, value]) => (
        <div key={label} className="hp-sheet rounded-lg border bg-card p-3">
          <dt className="text-xs text-muted-foreground">{label}</dt>
          <dd className="text-xl font-extrabold">{value}</dd>
        </div>
      ))}
    </dl>
  )
}

export default function ReportPage() {
  const settings = useSettings()
  const [range, setRange] = useState<ReportRange>(7)
  const local = useLive(
    async () => ({
      progress: await liveRows('reading_progress'),
      reviews: await liveRows('review_log'),
      states: await liveRows('user_term_states'),
      marks: (await liveRows('annotations')) as Annotation[],
    }),
    [],
    null,
  )
  // 맥이 꺼져 있으면 제목·뜻만 빠지고 숫자는 그대로 나온다.
  const papers = useQuery({ queryKey: ['papers'], queryFn: loadLibrary, retry: false })
  const vocab = useQuery({ queryKey: ['vocab'], queryFn: api.vocab, retry: false })

  if (!local) {
    return (
      <p role="status" className="p-4">
        불러오는 중…
      </p>
    )
  }
  const report = buildReport(
    { ...local, titles: papers.data ?? [], vocab: vocab.data ?? [] },
    range,
  )
  const empty =
    !report.papers.length && !report.cards && !report.hard.length && Object.values(report.marked).every((n) => !n)

  const send = async () => {
    try {
      await openMail(mailLink(settings.mailTo, report))
    } catch {
      toast.error("메일 앱을 열지 못했어요. '복사'해서 붙여 넣어 주세요.")
    }
  }
  const copy = async () => {
    if (await copyText(reportText(report))) toast.success('리포트를 복사했어요.')
    else toast.error('복사하지 못했어요.')
  }

  return (
    <main className="mx-auto w-full max-w-3xl space-y-4 p-4">
      <h2 className="hp-title text-2xl font-bold">
        <span className="hp-marker">공부 리포트</span>
      </h2>
      <p className="text-sm text-muted-foreground">{reportTitle(report)}</p>
      <div role="group" aria-label="기간" className="hp-screen flex gap-2">
        {RANGES.map(([value, label]) => (
          <Button
            key={label}
            size="sm"
            variant={range === value ? 'default' : 'outline'}
            aria-pressed={range === value}
            onClick={() => setRange(value)}
          >
            {label}
          </Button>
        ))}
      </div>
      <Numbers report={report} />

      {empty ? (
        <p className="hp-sheet rounded-lg border bg-card p-4">
          이 기간에는 기록이 없어요. 논문 한 섹션을 읽고 모르는 말을 눌러 보면 여기에 모여요.
        </p>
      ) : (
        <>
          {report.hard.length > 0 && (
            <section aria-label="아직 헷갈리는 낱말" className="hp-sheet space-y-2 rounded-lg border bg-card p-4">
              <h3 className="font-semibold">아직 헷갈리는 낱말</h3>
              <ul className="space-y-1 text-sm">
                {report.hard.map((word) => (
                  <li key={word.term} className="flex flex-wrap items-baseline gap-x-2">
                    <span className="font-serif text-base font-semibold">{word.term}</span>
                    <Badge variant="outline">{STATE_LABEL[word.state]}</Badge>
                    <span className="text-muted-foreground">{word.meaning}</span>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {report.papers.map((paper) => (
            <section
              key={paper.id}
              aria-label={paper.title}
              className="hp-sheet space-y-2 rounded-lg border bg-card p-4"
            >
              <h3 className="hp-title text-lg font-bold">
                <Link to={`/papers/${paper.id}`}>{paper.title}</Link>
              </h3>
              <p className="text-sm text-muted-foreground">
                읽은 섹션 {paper.sections}개 · 표시 {paper.marks.length}개
              </p>
              <ul className="space-y-1 text-sm">
                {paper.marks.map((mark, i) => (
                  <li key={mark.id} className={i < SHOWN_MARKS ? '' : 'hidden print:list-item'}>
                    <span className="font-semibold">{mark.label}</span> {mark.text}
                  </li>
                ))}
              </ul>
              {paper.marks.length > SHOWN_MARKS && (
                <p className="hp-screen text-sm text-muted-foreground">
                  나머지 {paper.marks.length - SHOWN_MARKS}개는 '복사'하면 모두 담겨요.
                </p>
              )}
            </section>
          ))}

          <div className="hp-screen space-y-3">
            <label className="block space-y-1 text-sm">
              <span className="font-semibold">리포트 받을 메일 (선택)</span>
              <Input
                type="email"
                autoComplete="email"
                placeholder="me@example.com"
                value={settings.mailTo}
                onChange={(event) => updateSettings({ mailTo: event.target.value })}
              />
              <span className="block text-muted-foreground">
                {settings.mailTo && !isMailAddress(settings.mailTo)
                  ? '주소 모양이 아니라서 받는 사람은 비운 채 열려요.'
                  : "이 기기에만 저장해요. 내 메일 앱이 열리고, 거기서 보내기를 눌러야 나가요. 안 열리면 '복사'해서 붙여 넣으세요."}
              </span>
            </label>
            <div className="flex flex-wrap gap-2">
              <Button onClick={() => void send()}>
                <Mail aria-hidden />
                메일로 보내기
              </Button>
              <Button variant="outline" onClick={() => void copy()}>
                <Copy aria-hidden />
                복사
              </Button>
              {canPrint() && (
                <Button variant="outline" onClick={() => window.print()}>
                  <Printer aria-hidden />
                  인쇄·PDF
                </Button>
              )}
            </div>
          </div>
        </>
      )}
    </main>
  )
}
