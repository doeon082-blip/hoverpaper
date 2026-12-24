/** 첫 실행 안내: 밑줄 → 누르기 → 알아/헷갈려/몰라. 30초면 끝난다. */

import { Button } from '@/components/ui/button'
import { updateSettings, useSettings } from '@/lib/settings'

export function Onboarding() {
  const { onboarded } = useSettings()
  if (onboarded) return null
  // 본문과 같은 폭으로 둔다. 안쪽 글씨가 작아 ch 폭은 바깥 상자에서 잰다.
  return (
    <div className="mx-auto max-w-(--reader-width,72ch)">
      <aside aria-label="처음 안내" className="hp-screen mb-4 rounded-xl border bg-muted p-3 text-sm">
        <p className="mb-1 font-semibold">처음이세요? 이렇게 읽어요</p>
        <ol className="list-inside list-decimal space-y-1">
          <li>분석을 누르면 어려운 말에 밑줄</li>
          <li>밑줄을 누르면 뜻, 알아·헷갈려·몰라 고르기</li>
          <li>글을 끌어 고르면 형광펜, 칠한 곳을 누르면 지우기</li>
        </ol>
        <Button size="sm" className="mt-2" onClick={() => updateSettings({ onboarded: true })}>
          알겠어요
        </Button>
      </aside>
    </div>
  )
}
