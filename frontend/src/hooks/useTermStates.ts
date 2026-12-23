/** '알아/헷갈려/몰라' 읽기와 저장. 저장은 이 기기에 먼저 하고 5초 안에 되돌릴 수 있다. */

import { useCallback, useMemo } from 'react'
import { toast } from 'sonner'

import { termKey } from '@/lib/highlight'
import { STATE_LABEL } from '@/lib/labels'
import type { KnowState, SyncRow, TermKind } from '@/lib/types'
import { useLive } from '@/lib/useLive'
import { liveRows, undo, write } from '@/sync/outbox'

export function useTermStates() {
  const rows = useLive(() => liveRows('user_term_states'), [], [] as SyncRow[])
  const states = useMemo(
    () => new Map(rows.map((r) => [String(r.term), r.state as KnowState])),
    [rows],
  )
  const hidden = useMemo(
    () => new Set([...states].filter(([, state]) => state === 'known').map(([term]) => term)),
    [states],
  )
  // shown: 알림에 보여 줄 말(약어는 원어 이름으로 저장하되 누른 말을 그대로 보여 준다).
  const setState = useCallback(async (term: string, kind: TermKind, state: KnowState, shown = term) => {
    const change = await write('user_term_states', {
      term: termKey(term),
      kind,
      state,
      source: 'button',
    })
    toast(`'${shown}' → ${STATE_LABEL[state]}`, {
      duration: 5000,
      action: { label: '되돌리기', onClick: () => void undo(change) },
    })
    return change
  }, [])
  return { states, hidden, setState }
}
