/** 첫 실행 안내: 밑줄 → 누르기 → 알아/헷갈려/몰라. 30초면 끝난다. */

import { Button } from '@/components/ui/button'
import { updateSettings, useSettings } from '@/lib/settings'

export function Onboarding() {
  const { onboarded } = useSettings()
  if (onboarded) return null
  return (
    <aside aria-label="처음 안내" className="mb-4 rounded-xl border bg-muted p-3 text-sm">
      <ol className="list-inside list-decimal space-y-1">
        <li>'이 섹션 분석'을 누르면 어려운 말에 밑줄이 생겨요.</li>
        <li>밑줄에 마우스를 올리거나 눌러서 설명을 봐요.</li>
        <li>알아 · 헷갈려 · 몰라를 고르면 다음부터 반영돼요.</li>
        <li>글을 드래그해 고르면 형광펜 색이 옆에 떠요.</li>
      </ol>
      <Button size="sm" className="mt-2" onClick={() => updateSettings({ onboarded: true })}>
        알겠어요
      </Button>
    </aside>
  )
}
