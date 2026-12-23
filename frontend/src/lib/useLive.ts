/** IndexedDB가 바뀌면 다시 읽는 훅. */

import { liveQuery } from 'dexie'
import { useEffect, useState } from 'react'

export function useLive<T>(query: () => Promise<T> | T, deps: unknown[], initial: T): T {
  const [value, setValue] = useState<T>(initial)
  useEffect(() => {
    const subscription = liveQuery(query).subscribe({
      next: (next) => setValue(() => next),
      error: (error) => console.warn('로컬 저장소 읽기 실패', error),
    })
    return () => subscription.unsubscribe()
    // query는 매번 새 함수라서 deps로만 다시 구독한다.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps)
  return value
}
