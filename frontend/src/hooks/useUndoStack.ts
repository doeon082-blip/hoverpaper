/** 필기 실행 취소·다시 실행. 한 번의 동작(여러 행)을 한 묶음으로 되돌린다. */

import { useCallback, useState } from 'react'

import { undo as undoChange, type Change } from '@/sync/outbox'

async function revert(changes: Change[]): Promise<Change[]> {
  const reversed: Change[] = []
  for (const change of [...changes].reverse()) reversed.push(await undoChange(change))
  return reversed
}

export function useUndoStack() {
  const [past, setPast] = useState<Change[][]>([])
  const [future, setFuture] = useState<Change[][]>([])

  const push = useCallback((changes: Change[]) => {
    setPast((list) => [...list.slice(-49), changes])
    setFuture([])
  }, [])

  const undo = useCallback(async () => {
    const last = past[past.length - 1]
    if (!last) return
    setPast((list) => list.slice(0, -1))
    const reversed = await revert(last)
    setFuture((list) => [...list, reversed])
  }, [past])

  const redo = useCallback(async () => {
    const next = future[future.length - 1]
    if (!next) return
    setFuture((list) => list.slice(0, -1))
    const restored = await revert(next)
    setPast((list) => [...list, restored])
  }, [future])

  return { push, undo, redo, canUndo: past.length > 0, canRedo: future.length > 0 }
}
