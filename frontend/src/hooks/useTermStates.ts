/** '알아/헷갈려/몰라' 읽기와 저장. 저장은 이 기기에 먼저 하고 5초 안에 되돌릴 수 있다. */

import { useCallback, useMemo } from 'react'
import { toast } from 'sonner'

import { termKey } from '@/lib/highlight'
import { STATE_LABEL } from '@/lib/labels'
import type { KnowState, SyncRow, TermKind } from '@/lib/types'
import { useLive } from '@/lib/useLive'
import { db } from '@/sync/db'
import { undo, write } from '@/sync/outbox'

/** 알림은 낱말마다 하나만. 여러 번 눌러도 겹겹이 쌓이지 않는다. */
function notify(term: string, text: string, back: () => Promise<unknown>): void {
  toast(text, {
    id: `state:${termKey(term)}`,
    duration: 5000,
    action: { label: '되돌리기', onClick: () => void back() },
  })
}

export function useTermStates() {
  const rows = useLive(
    async () =>
      (await db.rows.where('table').equals('user_term_states').toArray()).map((r) => r.row),
    [],
    [] as SyncRow[],
  )
  const states = useMemo(
    () =>
      new Map(
        rows.filter((r) => !r.deleted_at).map((r) => [String(r.term), r.state as KnowState]),
      ),
    [rows],
  )
  const kinds = useMemo(
    () => new Map(rows.map((r) => [String(r.term), r.kind as TermKind])),
    [rows],
  )
  // 표시를 푼 낱말. 서버 목록에 예전 상태가 남아 있어도 안 보여 준다.
  const cleared = useMemo(
    () => new Set(rows.filter((r) => r.deleted_at).map((r) => String(r.term))),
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
    notify(term, `'${shown}' → ${STATE_LABEL[state]}`, () => undo(change))
    return change
  }, [])
  /** 눌려 있는 상태를 다시 누르면 표시를 푼다(복습에서도 빠진다). */
  const clearState = useCallback(
    async (term: string, kind: TermKind, state: KnowState, shown = term) => {
      const row = { term: termKey(term), kind, state, source: 'button' }
      const change = await write('user_term_states', row, { deleted: true })
      if (change.after) {
        notify(term, `'${shown}' 표시를 지웠어요`, () => write('user_term_states', row))
      }
    },
    [],
  )
  return { states, kinds, cleared, hidden, setState, clearState }
}
