/** 서류 훑기: 파일이나 붙여 넣은 글에서 할 일·날짜·금액·핵심 문장을 먼저 보여 준다. */

import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { useLocation } from 'react-router-dom'

import { SpeakButton } from '@/components/SpeakButton'
import { Tidy } from '@/components/Tidy'
import { Translation } from '@/components/Translation'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { DocumentError, readDocument } from '@/lib/documents'
import { canPrint } from '@/lib/platform'
import { MAX_SCAN_CHARS, scanText, type ScanReport } from '@/lib/scan'
import { speak } from '@/lib/speak'

const SAMPLE = `1 2027년 1학기 장학금 안내
장학금 신청 서류는 2027년 2월 26일까지 학과 사무실에 제출해야 합니다.
지원 금액은 한 학기 1,500,000원이며 성적과 소득을 함께 봅니다.
2 제출 서류
신청서, 성적 증명서, 소득 증명서를 모두 내야 합니다.
서류가 하나라도 빠지면 장학금 심사에서 제외됩니다.
결과는 3월 15일에 문자로 알려 드립니다.`

function Card({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section aria-label={title} className="hp-sheet space-y-2 rounded-lg border bg-card p-4">
      <h3 className="hp-title text-lg font-semibold">{title}</h3>
      {children}
    </section>
  )
}

function Lines({ items }: { items: string[] }) {
  return (
    <ul className="list-disc space-y-1 pl-5">
      {items.map((item) => (
        <li key={item} className="break-words">
          {item}
        </li>
      ))}
    </ul>
  )
}

export default function ScanPage() {
  const passed = useLocation().state as { text?: string; title?: string } | null
  const [text, setText] = useState(passed?.text ?? '')
  const [name, setName] = useState(passed?.title ?? '')
  // 결과 카드와 번역·정리는 같은 글을 쓴다(훑은 뒤 입력칸을 고쳐도 섞이지 않게).
  const [report, setReport] = useState<(ScanReport & { body: string; turn: number }) | null>(null)
  const [message, setMessage] = useState('')
  const latest = useRef(0)

  // 나중에 시작한 것만 화면에 남긴다(큰 파일을 연달아 고를 때).
  const run = useCallback(async (load: () => Promise<string>, onRead?: (body: string) => void) => {
    const turn = ++latest.current
    setMessage('읽는 중…')
    setReport(null)
    try {
      const body = await load()
      if (turn !== latest.current) return
      onRead?.(body)
      const found = await scanText(body)
      if (turn !== latest.current) return
      if (found.sentences === 0) return setMessage('읽을 글이 없어요.')
      setReport({ ...found, body, turn })
      setMessage(body.length > MAX_SCAN_CHARS ? '글이 아주 길어 앞부분만 봤어요.' : '')
    } catch (error) {
      if (turn !== latest.current) return
      setMessage(
        error instanceof DocumentError ? error.message : '읽지 못했어요. 다른 파일로 해 주세요.',
      )
    }
  }, [])

  // 읽던 논문에서 넘어오면 바로 훑는다.
  const first = useRef(passed?.text)
  useEffect(() => {
    const body = first.current
    if (body) void run(async () => body)
  }, [run])

  const open = (file: File | undefined) => {
    if (!file) return
    setName(file.name)
    void run(() => readDocument(file), setText)
  }

  return (
    <main className="mx-auto max-w-3xl space-y-4 p-4">
      <div className="hp-screen space-y-3">
        <h2 className="hp-title text-2xl font-bold">
          <span className="hp-marker">서류 훑기</span>
        </h2>
        <p className="text-sm text-muted-foreground">
          안내문, 계약서, 공지, 논문을 넣으면 할 일·날짜·금액·핵심 문장을 먼저 보여 줘요. 글은 이
          브라우저 밖으로 나가지 않아요.
        </p>
        <div className="flex flex-wrap gap-2">
          <label className="inline-flex min-h-11 cursor-pointer items-center rounded-lg bg-primary px-4 font-medium text-primary-foreground focus-within:ring-3 focus-within:ring-ring/50">
            파일 열기 (PDF·워드·한글·텍스트)
            <input
              type="file"
              accept=".pdf,.docx,.hwpx,.txt,.md,.csv,text/*,application/pdf"
              className="sr-only"
              onChange={(event) => {
                open(event.target.files?.[0])
                event.target.value = ''
              }}
            />
          </label>
          <Button
            variant="outline"
            onClick={() => {
              setText(SAMPLE)
              setName('예시 안내문')
              void run(async () => SAMPLE)
            }}
          >
            예시로 해 보기
          </Button>
        </div>
        <Textarea
          aria-label="훑어볼 글"
          placeholder="여기에 글을 붙여 넣어도 돼요."
          className="max-h-60 min-h-28"
          value={text}
          onChange={(event) => {
            setText(event.target.value)
            setName('')
          }}
        />
        <Button disabled={!text.trim()} onClick={() => void run(async () => text)}>
          훑어보기
        </Button>
        {message && <p role="status">{message}</p>}
      </div>
      {report && (
        <div className="space-y-3">
          <p className="font-medium" role="status">
            {name && `${name} · `}약 {report.minutes}분 읽기 · 문장 {report.sentences}개
            {report.level && ` · 난이도 ${report.level}`}
          </p>
          <div className="hp-screen flex flex-wrap gap-2">
            {report.summary.length > 0 && (
              <SpeakButton
                text={[...report.todos, ...report.summary].join('\n')}
                label="중요한 문장 듣기"
                caption="중요한 문장 듣기"
              />
            )}
            {canPrint() && (
              <Button size="sm" variant="outline" onClick={() => window.print()}>
                결과 인쇄·PDF
              </Button>
            )}
          </div>
          <div className="hp-result space-y-3">
            <Tidy key={`tidy-${report.turn}`} text={report.body} />
            <Translation key={`translate-${report.turn}`} text={report.body} />
            {report.todos.length > 0 && (
              <Card title="해야 할 일이 보이는 문장">
                <Lines items={report.todos} />
              </Card>
            )}
            {report.dates.length + report.money.length > 0 && (
              <Card title="날짜와 금액">
                <div className="flex flex-wrap gap-2">
                  {[...report.dates, ...report.money].map((item) => (
                    <span key={item} className="hp-marker font-medium">
                      {item}
                    </span>
                  ))}
                </div>
              </Card>
            )}
            {report.summary.length > 0 && (
              <Card title="핵심으로 보이는 문장">
                <p className="text-sm text-muted-foreground">
                  자주 나오는 말로 고른 원문 그대로예요. 요약해서 새로 쓴 글이 아니에요.
                </p>
                <Lines items={report.summary} />
              </Card>
            )}
            {report.keywords.length > 0 && (
              <Card title="자주 나오는 말">
                <div className="flex flex-wrap gap-1.5">
                  {report.keywords.map(({ word, count }) => (
                    <Button key={word} className="hp-keep" size="sm" variant="outline" onClick={() => speak(word)}>
                      {word} <span className="text-muted-foreground">{count}</span>
                    </Button>
                  ))}
                </div>
              </Card>
            )}
            {report.outline.length > 0 && (
              <Card title="차례">
                <Lines items={report.outline} />
              </Card>
            )}
          </div>
        </div>
      )}
    </main>
  )
}
